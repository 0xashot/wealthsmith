/**
 * Approved copy used by step 3 interactions.
 *
 * Every string below is quoted verbatim from a design-system source of
 * truth (cited per constant). Nothing here is invented copy — per
 * content/ui-copy-rules.md and README.md ("Do not invent copy if approved
 * copy exists").
 */

/* ---------- Wallet menu (content/wallet-copy.md) ---------- */

/** content/wallet-copy.md — Wallet Menu Copy, the only menu item. */
export const WALLET_MENU_DISCONNECT = "Disconnect Wallet";

/** Global Nav icon-only refresh button (connected mode): tooltip + accessible label. */
export const REFRESH_DASHBOARD_TOOLTIP = "Refresh dashboard";

/** Global Nav "Trust" dropdown (between Goal and Support): trigger label + menu items. */
export const TRUST_NAV_LABEL = "Trust";
export const TRUST_MENU_OPEN_LABEL = "Open Trust menu";
export const TRUST_MENU_ITEMS = [
  { id: "strategy_lab", label: "Strategy Lab" },
  { id: "vetting", label: "Vetting" },
] as const;

/* ---------- Disconnected dashboard states ---------- */

/** content/wallet-copy.md — Wallet Disconnected Copy, empty state title */
export const DISCONNECTED_TITLE = "No wallet connected";

/** rules/wallet-and-custody-rules.md — Wallet Disconnected State, example empty copy */
export const DISCONNECTED_DESCRIPTION =
  "Connect your wallet to personalize your portfolio and suggestions.";

/** rules/wallet-and-custody-rules.md — same example, second line */
export const DISCONNECTED_HELPER = "Your funds stay in your wallet.";

/** components/global-nav.md / content — approved CTA label */
export const CONNECT_WALLET_LABEL = "Connect Wallet";
/** Shortened Global Nav CTA label shown ONLY on mobile (<1280px). */
export const CONNECT_WALLET_SHORT = "Connect";

/** patterns/dashboard-layout.md — Suggestions empty state */
export const SUGGESTIONS_EMPTY_TITLE = "No suggestions yet";
export const SUGGESTIONS_EMPTY_DESCRIPTION =
  "Complete your plan or connect a wallet to generate personalized suggestions.";

/** components/metric-card.md — Unavailable state example */
export const METRIC_UNAVAILABLE = "Connect a wallet to see this metric.";

/** components/metric-card.md — Missing Values, preferred meaningful empty state */
export const METRIC_NOT_AVAILABLE = "Not available";

/** components/chart.md — Empty State examples */
export const GROWTH_EMPTY = "No projected growth data available.";
export const ALLOCATION_EMPTY = "Connect a wallet to view allocation.";

/* ---------- Smith AI panel (content/smith-ai-copy.md; patterns) ---------- */

/** content/smith-ai-copy.md — Safety Note, approved */
export const SMITH_SAFETY_NOTE = "Smith AI can make mistakes. Check important info.";

/**
 * How Smith opens a panel, on EVERY surface that has a dashboard behind it
 * (Demo Mode and a connected wallet). It introduces Smith and says what it is
 * actually useful for, and it claims nothing about the portfolio, so it stays
 * true in every state and cannot drift as the data changes.
 *
 * Shared deliberately: the two surfaces had separate openers that described
 * different products, and the connected one described a state the app had
 * grown out of.
 */
export const SMITH_INTRO_OPENER =
  "Hi, I’m Smith. I can explain anything on your dashboard — how your Safety Buffer target is " +
  "set, why a suggestion came out on top, what a protocol handoff does, and what WealthSmith " +
  "can and cannot see.";

/** content/smith-ai-copy.md — uncertainty template with its approved example next step */
export const SMITH_FALLBACK =
  "I don’t have enough product information to answer that confidently. Check the Support page or contact us for help.";

/** patterns/dashboard-layout.md — accessibility example */
export const SMITH_CLOSE_LABEL = "Close Ask Smith AI panel";
/** Short hover/focus tooltip on the Ask Smith AI close control. */
export const SMITH_CLOSE_TOOLTIP = "Close";

/** Ask Smith AI header "More" menu — mirrors the onboarding More menu. Clear
 *  History resets the conversation to Smith's opener; Send Feedback is an
 *  explain-only affordance (no message is sent, matching the prototype). */
export const SMITH_MORE = "More";
export const SMITH_CLEAR_HISTORY = "Clear History";
export const SMITH_SEND_FEEDBACK = "Send Feedback";

/** Per-message like/dislike tooltips + accessible labels. */
export const SMITH_FEEDBACK_HELPFUL = "Helpful";
export const SMITH_FEEDBACK_NOT_HELPFUL = "Not helpful";

/** Send Feedback sub-page (opened from the More menu or a message thumb).
 *  Explain-only: nothing is sent — matching the prototype's non-sending Contact Us. */
export const SMITH_FEEDBACK_BACK = "Back";
export const SMITH_FEEDBACK_SUBTITLE = "Tell us what’s on your mind";
export const SMITH_FEEDBACK_RATING_LABEL = "Was Smith AI helpful?";
export const SMITH_FEEDBACK_MESSAGE_LABEL = "Message";
export const SMITH_FEEDBACK_MESSAGE_ERROR = "Tell us what you’d like to share";
export const SMITH_FEEDBACK_NOTE = "WealthSmith doesn’t use your data to train AI models.";
export const SMITH_FEEDBACK_SENT_TOAST = "Feedback sent";

/** Clear History confirmation (destructive) + its success toast. */
export const SMITH_CLEAR_CONFIRM_TITLE = "Clear Smith AI History?";
export const SMITH_CLEAR_CONFIRM_BODY =
  "This will remove your Smith AI history and you won’t be able to restore it.";
export const SMITH_CLEAR_CONFIRM_CANCEL = "Cancel";
export const SMITH_HISTORY_CLEARED_TOAST = "History cleared";

/** components/smith-ai-initial-loading-state.md — visible + status copy shown with
 *  the first-open Smith AI loading animation (paired copy, per the animation
 *  registry). Calm, non-hype; no live-AI / execution / fund-movement implication. */
export const SMITH_INITIAL_LOADING_LABEL = "Smith AI getting ready";

/**
 * Page-appropriate Ask Smith AI accessible labels. The connected Dashboard
 * fixture's label ("Ask Smith AI about this dashboard") is dashboard-specific,
 * so the other connected pages use their own accurate labels instead of reusing
 * it. Visible button text is unchanged (still "Ask Smith AI"); only the
 * accessible name differs. Dashboard keeps its fixture label; Demo keeps the
 * demo fixture's already demo-aware label.
 */
export const ASK_SMITH_LABEL_PORTFOLIO = "Ask Smith AI about your portfolio";
export const ASK_SMITH_LABEL_GOAL = "Ask Smith AI about your goal settings";
export const ASK_SMITH_LABEL_SUPPORT = "Ask Smith AI about support topics";
export const ASK_SMITH_LABEL_STRATEGY_LAB = "Ask Smith AI about the Strategy Lab";

/* ---------- Demo Mode (verbatim from demo fixtures / demo-mode-rules.md) ---------- */

/** components/global-nav.md / rules/demo-mode-rules.md — primary CTA */
export const TRY_DEMO_MODE = "Try Demo Mode";
/** Shortened Global Nav CTA label shown ONLY on mobile (<1280px). */
export const TRY_DEMO_MODE_SHORT = "Demo";

/** Hover tooltip on the disabled Portfolio / Goal / Support nav items (disconnected / onboarding). */
export const NAV_DISABLED_TOOLTIP =
  "Available once your wallet is connected and onboarding is complete.";

/** Mobile Global Nav — hamburger button + slide-in nav drawer. */
export const NAV_MENU_OPEN = "Open menu";
export const NAV_MENU_CLOSE = "Close menu";
export const NAV_MENU_TITLE = "Menu";

/** dashboard-demo-state.json demo_banner.title (also announcement.md) */
export const DEMO_BANNER_TITLE = "You’re in demo mode.";

/** dashboard-demo-state.json demo_banner.description */
export const DEMO_BANNER_DESCRIPTION =
  "This is a sample portfolio. Connect your wallet to personalize WealthSmith with your real portfolio.";

/** dashboard-demo-state.json demo_banner.actions[0].label */
export const DEMO_BANNER_EXIT = "Exit Demo";

/** Shortened banner exit label used only on mobile (< 1280px). */
export const DEMO_BANNER_EXIT_SHORT = "Exit";

/** dashboard-demo-state.json demo_banner.actions[1].label */
export const DEMO_BANNER_CONNECT = "Connect Wallet";

/** Shortened banner connect label used only on mobile (< 1280px). */
export const DEMO_BANNER_CONNECT_SHORT = "Connect";

/** dashboard-demo-state.json demo_banner.accessibility.label */
export const DEMO_BANNER_ARIA = "Demo Mode is active. This is a sample portfolio.";

/** dashboard-demo-state.json state_transitions.exit_demo.copy.toast */
export const DEMO_EXIT_TOAST = "Exited Demo Mode";

/**
 * protocol-jupiter-swap.json toast_after_click.message (same approved string
 * the connected slice uses via state_transitions.open_protocol_handoff).
 */
export const PROTOCOL_OPENED_TOAST = "Opened protocol in a new tab";

/* ---------- Connect Wallet modal (content/wallet-copy.md) ---------- */

/** content/wallet-copy.md — Connect Wallet Modal, modal title (also `wallet.connect.modal_title`). */
export const WALLET_CONNECT_MODAL_TITLE = "Connect Wallet";

/** content/wallet-copy.md — Connect Wallet Modal, intro copy (`wallet.connect.intro`). */
export const WALLET_CONNECT_INTRO = "Choose a wallet to continue.";

/** content/wallet-copy.md — Connect Wallet Modal, safety helper (`wallet.connect.helper`). */
export const WALLET_CONNECT_HELPER =
  "WealthSmith reads balances and positions only. Your funds stay in your wallet.";

/** content/wallet-copy.md — Connect Wallet Modal, security note (`wallet.security.seed_phrase`). */
export const WALLET_CONNECT_SECURITY_NOTE = "Never share your seed phrase or private key.";

/** content/wallet-copy.md — Wallet Connection Loading, button/modal pending (`wallet.loading.connecting`). */
export const WALLET_CONNECTING = "Connecting...";

/** patterns/wallet-connection.md — Modal Accessibility, close button accessible label. */
export const WALLET_CONNECT_CLOSE_LABEL = "Close connect wallet dialog";

/** Legal note shown under the wallet list; the two labels link out (new tab). */
export const WALLET_CONNECT_TERMS_LABEL = "Terms of Service";
export const WALLET_CONNECT_TERMS_URL = "https://wealthsmith.ai/terms.html";
export const WALLET_CONNECT_PRIVACY_LABEL = "Privacy Policy";
export const WALLET_CONNECT_PRIVACY_URL = "https://wealthsmith.ai/privacy.html";

/* content/wallet-copy.md — Wallet Not Installed / connection-failed / rejected states. */
export const WALLET_NOT_DETECTED_ROW = "Not detected";
export const WALLET_NOT_DETECTED_TITLE = "Wallet not detected";
export const WALLET_NOT_DETECTED_DESC = "Install or open a supported wallet, then try again.";
export const WALLET_CONNECT_FAILED_TITLE = "Wallet connection failed";
export const WALLET_CONNECT_FAILED_DESC =
  "We couldn’t connect to your wallet. Try again or choose another supported wallet.";
export const WALLET_REJECTED_TITLE = "Connection not approved";
export const WALLET_REJECTED_DESC = "You did not approve the connection in your wallet.";
export const WALLET_TRY_AGAIN = "Try Again";

/* Live Wallet Assets — read-only wallet portfolio discovery (patterns/portfolio-overview.md,
 * rules/wallet-and-custody-rules.md). Read-only; no values/APY invented. */
export const LIVE_WALLET_TITLE = "Live Wallet Assets";
export const LIVE_WALLET_DESC =
  "Read-only view of what your connected wallet holds. Balances are read from the blockchain — nothing is moved or signed.";
export const LIVE_WALLET_LOADING = "Reading your wallet…";
export const LIVE_WALLET_ERROR_TITLE = "Couldn’t read your wallet";
export const LIVE_WALLET_ERROR_DESC =
  "We couldn’t read your wallet right now. Try again in a moment.";
export const LIVE_WALLET_EMPTY_TITLE = "No readable assets found";
export const LIVE_WALLET_EMPTY_DESC =
  "This wallet holds no assets we can read yet.";
export const LIVE_WALLET_REFRESH = "Refresh";
export const LIVE_WALLET_NOTE =
  "Read-only wallet view. Amounts are on-chain balances; USD values and APY are sourced from public price/yield feeds where available (else “—”), and no action is taken.";

/* Partial-read warnings + total-failure error (patterns/portfolio-overview.md —
 * Partial Data State / Error States; rules/wallet-and-custody-rules.md — Wallet
 * Error States). Independent reads mean one failure never hides the others. */
export const LIVE_WALLET_WARNING_TOKEN2022 =
  "Some Token-2022 assets couldn’t be read from the current RPC.";
export const LIVE_WALLET_ERROR_ALL = "Couldn’t read wallet assets. Try again.";
/** Under the wallet-read error banner: the Dashboard cards that need the wallet say they are waiting for it, instead
 *  of asking for plan details the user has already given (2026-12-14). New wording — for Ashot's review. */
export const WALLET_READ_WAITING = "Shown once your wallet can be read.";
/**
 * The Portfolio page when the wallet could not be read and there is no earlier read to show (WalletReadErrorPage,
 * 2026-12-14): a page of its own instead of an empty portfolio. New wording — for Ashot's review.
 */
export const PORTFOLIO_READ_ERROR_TITLE = "We can’t show your portfolio right now";
export const PORTFOLIO_READ_ERROR_BODY =
  "We couldn’t read your wallet’s balances. Your funds aren’t affected — this only changes what we can show here.";
export const PORTFOLIO_READ_ERROR_HINT = "This usually clears up within a minute. Try again, or come back shortly.";
export const PORTFOLIO_READ_ERROR_RETRY = "Refresh";
export const PORTFOLIO_READ_ERROR_RETRYING = "Refreshing…";

/* Real Connected Wallet Mode — safe live-data states shown instead of fixture
 * portfolio values when a real wallet is connected (patterns/wallet-connection.md
 * — Data Mode Separation, patterns/dashboard-layout.md — Real Connected Wallet
 * Dashboard, rules/financial-logic-boundaries.md). No fixture values, Top Pick,
 * suggestions, allocation, or USD portfolio value are presented as the user's. */
export const REAL_WALLET_CONNECTED_TITLE = "Wallet connected";
export const REAL_WALLET_CONNECTED_DESC =
  "Live wallet assets are shown below. No funds are moved. WealthSmith is reading wallet data only.";
export const REAL_WALLET_NO_FUNDS_NOTE =
  "No funds are moved. WealthSmith is reading wallet data only.";

/** Wallet summary fact labels (counts / on-chain balances only — not financial logic). */
export const REAL_WALLET_FACT_ASSETS = "Assets detected";
export const REAL_WALLET_FACT_NATIVE_SOL = "Native SOL";
export const REAL_WALLET_FACT_TOKENS = "SPL tokens";
export const REAL_WALLET_FACT_LST = "Staked (LST)";
export const REAL_WALLET_FACT_PROTOCOLS = "Recognized protocols";
export const REAL_WALLET_FACT_NONE = "None detected";

/** Portfolio value: unavailable until pricing exists (no invented USD value). */
export const REAL_WALLET_VALUE_TITLE = "Portfolio Value";
export const REAL_WALLET_VALUE_DESC =
  "Portfolio value needs pricing data before it can be shown.";

/* Suggestion Engine copy (content/suggestion-card-copy.md) — approved template
 * strings resolved from the engine's title_key / description_key. The engine
 * emits KEYS only; this map is for the card copy mapper (later step). */
export const SUGGESTION_BUFFER_TITLE = "Top Up Your Safety Buffer";
export const SUGGESTION_BUFFER_DESCRIPTION =
  "Your stablecoin reserve is below target. Add funds to fully cover your Safety Buffer before investing further.";
/* Detailed, numbers-rich buffer body for a definite (non-range, non-plan) shortfall.
 * {current}/{coveredMonths}/{targetMonths} come from the canonical Safety Buffer
 * assessment — never invented. Both month values are BARE NUMBERS here (the
 * sentence supplies the unit), unlike the metric cards which carry their own.
 * The hyphenated "{targetMonths}-month target" reads correctly at EVERY value
 * ("0.4 of your 1-month target", "4 of your 6-month target") and matches the
 * near-target variant's existing "your {months}-month Safety Buffer target".
 *
 * One sentence, one comparison: where you are against where you're aiming. The
 * "add {shortfall}" instruction lives in the card's action line ("Add $2,000 to
 * your Safety Buffer."), and the target DOLLAR figure is the modal's "Target"
 * metric — repeating either here just said the same thing twice. */
export const SUGGESTION_BUFFER_SHORTFALL_DETAIL =
  "You have {current} in your Safety Buffer, covering {coveredMonths} of your {targetMonths}-month target.";
/* Range shortfall (some stablecoin value is still being verified): {current} confirmed + {beingVerified} pending
 * against {target}; the confirmed minimum to add now is {shortfall}, and {additional} more may be needed later. */
export const SUGGESTION_BUFFER_RANGE_DETAIL =
  "You have {current} confirmed in your Safety Buffer, and another {beingVerified} is still being verified. Your target is {target}. Add at least {shortfall} now; depending on the verification result, you may need another {additional} later.";
/* Small definite gap where the covered months round to the target months — the "enough to cover N months / target
 * N months" phrasing would read as funded, so state the gap directly. {shortfall}/{months} from the assessment. */
export const SUGGESTION_BUFFER_NEARTARGET_DETAIL =
  "You’re {shortfall} short of your {months}-month Safety Buffer target. Add {shortfall} in USDC to fully fund it before investing further.";
/* Below-minimum informational gap ("nearly funded"): the exact remaining gap is too small for a separate top-up. */
export const SUGGESTION_BUFFER_NEARLY_FUNDED_DETAIL =
  "You’re {shortfall} short of your Safety Buffer target. The remaining gap is too small for a separate top-up, so you can cover it with your next contribution.";
/* Plan-backed shortfall where the next planned contribution FULLY covers the gap → complete it via that contribution. */
export const SUGGESTION_BUFFER_PLAN_DETAIL =
  "Your Safety Buffer is {shortfall} below target. Direct your next planned contribution to USDC to fully fund it before investing further.";
/* A frozen (not transferable) stablecoin is excluded from the eligible reserve:
 * {verified} + a count-aware clause about the excluded holding(s).
 *
 * States the eligible position and WHY it is lower than expected — nothing else.
 * The amount to add is the card's action line ("Add $2,000 to your Safety
 * Buffer.") and the modal's emphasized "Amount to add" card; the target is the
 * modal's "Target" card. Repeating either here said the same thing twice. */
export const SUGGESTION_BUFFER_FROZEN_DETAIL =
  "You have {verified} in eligible stablecoins. {frozenClause}";
export const SUGGESTION_BUFFER_FROZEN_ONE =
  "One stablecoin holding is frozen and can’t be used as a liquid reserve, so it isn’t counted.";
export const SUGGESTION_BUFFER_FROZEN_MANY =
  "{n} stablecoin holdings are frozen and can’t be used as a liquid reserve, so they aren’t counted.";
/* Step 21C — canonical Safety Buffer state copy. Honest, review-only, and never treats unresolved value as zero,
 * never presents a plan amount as the total gap, and never implies immediate transfer capability. */
export const SUGGESTION_BUFFER_RANGE_DESCRIPTION =
  "Your stablecoin reserve is below target. Additional stablecoin value is still being verified and may reduce the remaining gap.";
export const SUGGESTION_BUFFER_PLAN_DESCRIPTION =
  "Part of your next contribution is allocated to your Safety Buffer. The confirmed gap after this contribution is shown separately.";
/* Plan-backed PARTIAL: the next contribution reduces but does not close the confirmed gap — direct it to USDC and
 * state plainly that the remaining amount still needs adding afterward. {shortfall} is the confirmed gap (Amount needed). */
export const SUGGESTION_BUFFER_PLAN_PARTIAL_DETAIL =
  "Your Safety Buffer is {shortfall} below target. Use your next contribution toward USDC to reduce the gap. You’ll still need to add the remaining amount afterward.";
export const SUGGESTION_BUFFER_NEARLY_FUNDED_TITLE = "Safety Buffer Is Nearly Funded";
export const SUGGESTION_BUFFER_NEARLY_FUNDED_DESCRIPTION =
  "The remaining gap is below the current action threshold.";
export const SUGGESTION_BUFFER_UNRESOLVED_TITLE = "Verify Your Safety Buffer";
export const SUGGESTION_BUFFER_UNRESOLVED_DESCRIPTION =
  "Some stablecoin value has not yet been verified as available, so your exact Safety Buffer gap is still unknown.";
export const SUGGESTION_BUFFER_TARGET_UNAVAILABLE_TITLE = "Complete Safety Buffer Setup";
export const SUGGESTION_BUFFER_TARGET_UNAVAILABLE_DESCRIPTION =
  "Add the missing financial details so we can calculate your Safety Buffer target.";
export const SUGGESTION_BUFFER_COVERAGE_UNAVAILABLE_TITLE = "Safety Buffer Coverage Is Unavailable";
export const SUGGESTION_BUFFER_COVERAGE_UNAVAILABLE_DESCRIPTION =
  "We could not verify enough portfolio data to calculate your current Safety Buffer coverage.";
export const SUGGESTION_REBALANCE_TITLE = "Rebalance Your Allocation";
export const SUGGESTION_REBALANCE_OVERWEIGHT_DESCRIPTION =
  "Your crypto allocation is above your target. Review whether you want to move part of it toward stablecoins.";
export const SUGGESTION_REBALANCE_UNDERWEIGHT_DESCRIPTION =
  "Your crypto allocation is below your target. Review whether you want to move excess stablecoins toward crypto exposure.";
/* Step 18D — phase-one stables→crypto copy: names the verified USDC source, the SOL destination, and the
 * protected Safety Buffer; distinguishes full vs partial correction. Review-only; no execution/guarantee. */
export const SUGGESTION_REBALANCE_STABLES_FULL_DESCRIPTION =
  "Your stablecoin allocation is above target. Consider moving part of your verified excess USDC into SOL while keeping your Safety Buffer fully covered.";
export const SUGGESTION_REBALANCE_STABLES_PARTIAL_DESCRIPTION =
  "Your stablecoin allocation is above target. Use verified excess USDC to partially close the gap in your SOL allocation while keeping your Safety Buffer covered.";
/* Step 18F — phase-one crypto→stables copy: names the direct-wallet SOL source, the USDC destination, and
 * the protected 0.1 SOL operating reserve; distinguishes full vs partial correction. Review-only; no
 * execution/guarantee, no received-USDC amount, no route/slippage. Dynamic amounts live in supporting data. */
export const SUGGESTION_REBALANCE_CRYPTO_FULL_DESCRIPTION =
  "Your crypto allocation is above target. Consider moving part of your direct-wallet SOL into USDC while keeping 0.1 SOL available for wallet activity.";
export const SUGGESTION_REBALANCE_CRYPTO_PARTIAL_DESCRIPTION =
  "Your crypto allocation is above target. Available direct-wallet SOL could partially close the gap in your stablecoin allocation while keeping 0.1 SOL available for wallet operations.";
/* Step 21E — the On Track claim is NARROWED to match the exact evaluated scope (Safety Buffer verified complete +
 * canonical crypto allocation inside the ±10pp review range). It must never imply overall plan/portfolio health,
 * goal/contribution progress, "no changes needed", or that unevaluated dimensions are healthy. */
export const SUGGESTION_ON_TRACK_TITLE = "Your Safety Buffer and Allocation Are Within Range";
export const SUGGESTION_ON_TRACK_DESCRIPTION =
  "Your Safety Buffer is fully funded, and your crypto allocation is within the current review range.";
/**
 * RWA TARGET — OWNER-APPROVED WORDING, 2026-12-23 (Ashot: "wording looks good"; wallet/goldClass.ts,
 * GOLD_RWA_ANSWERS_RECORD). The On Track sentence for a user WITH an RWA target whose RWA share has reached its target:
 * the sentence above with "your allocation" in place of "your crypto allocation" (decision 7: "agree on both"). While
 * his RWA is under its target he keeps the sentence above, as before he switched gold on. Reachable only while
 * GOLD_CLASS_ENABLED (wallet/goldClass.ts) is on AND the user switched gold on AND his share is above 0 — it is off, so
 * no user sees this today. (Until that approval this sentence was marked as proposed.)
 * (2026-12-30: the switch is ON since that day: wallet/goldClass.ts, GOLD_TURN_ON_RECORD.)
 */
export const SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET =
  "Your Safety Buffer is fully funded, and your allocation is within the current review range.";
/* Step 21H — On Track multi-card informational set (shown together only when the narrow On Track scope is
 * verified). Cards 1 & 2 are review PROMPTS (they invite the user to re-check inputs WealthSmith cannot verify),
 * card 3 states only the verified Safety Buffer completeness. {placeholders} are interpolated from real inputs;
 * a card is omitted (fail closed) when its value is unknown — never a placeholder or invented figure. */
export const SUGGESTION_ON_TRACK_GOAL_TITLE = "Goal Check: {goal}?";
export const SUGGESTION_ON_TRACK_GOAL_DESCRIPTION =
  "Your plan is set for a {horizon} horizon. If that has changed, we can recalibrate your risk level.";
export const SUGGESTION_ON_TRACK_EXPENSE_TITLE = "Expense Benchmark";
export const SUGGESTION_ON_TRACK_EXPENSE_DESCRIPTION =
  "Your plan assumes {expenses}/mo in expenses. Is this still accurate, or has your cost of living shifted?";
export const SUGGESTION_ON_TRACK_BUFFER_TITLE = "Safety Buffer: 100% Funded";
export const SUGGESTION_ON_TRACK_BUFFER_DESCRIPTION =
  "You have {months} months of expenses secured in USDC. This protects your growth assets from market volatility.";
export const SUGGESTION_ON_TRACK_BUFFER_CHIP = "Protected";
/* Review-Goal CTA on the Goal Check / Expense Benchmark cards — opens the Goal page (in-app view switch). */
export const SUGGESTION_ON_TRACK_REVIEW_GOAL_CTA = "Review Goal";
/* Copy for the full suggestion category set. Non-advisory, non-promissory,
 * non-transactional. */
export const SUGGESTION_CAPITAL_EFFICIENCY_TITLE = "Review Idle Assets";
export const SUGGESTION_CAPITAL_EFFICIENCY_DESCRIPTION =
  "Some assets are not currently contributing to your plan and may be worth reviewing.";
export const SUGGESTION_STAKING_TITLE = "Put Idle SOL to Work";
export const SUGGESTION_STAKING_DESCRIPTION =
  "You have liquid SOL that may be eligible for staking or liquid staking.";
/* When a protocol is selected (e.g. the JitoSOL read-only beta), the card names it. `{protocol}` is replaced
 * with the selected protocol name in the card mapper; the generic copy above is the no-protocol fallback. */
export const SUGGESTION_STAKING_SELECTED_TITLE = "Stake SOL on {protocol}";
/**
 * NO LIVE RATE (Ashot, 2026-12-01): the staking card stays and says the rate is not available — no
 * stale or written-in figure — and its review hands off to Jupiter. Reviewed by Ashot 2026-12-01.
 */
export const SUGGESTION_STAKING_NO_RATE_DETAIL =
  "You have {amount} SOL available to stake. The live staking rate isn’t available right now. You can still stake it on {protocol}, while keeping {reserve} SOL available for wallet activity.";
export const STAKE_RATE_UNAVAILABLE_VALUE = "Not available";
export const STAKE_RATE_UNAVAILABLE_TOOLTIP = "The live staking rate isn’t available right now, so no estimate is shown.";
/** The review's hand-off button when there is no live rate; opens Jupiter's staking page in a new tab. */
export const stakeExternalCtaLabel = (protocol: string): string => `Stake on ${protocol}`;
export const SUGGESTION_STAKING_SELECTED_DESCRIPTION =
  "You have liquid SOL that could earn staking rewards through {protocol}.";
/* 24J — richer selected-protocol body naming the eligible amount, the estimated (real, sourced) APY, and the kept
 * operating reserve. Set as a descriptionOverride once a protocol + its APY are known. Never a promised return.
 * {amount}=eligible SOL, {protocol}=selected name, {apy}=sourced APY %, {reserve}=fee reserve SOL. */
export const SUGGESTION_STAKING_SELECTED_DETAIL =
  "You have {amount} SOL available to stake. Stake it through {protocol} to earn an estimated {apy}% APY, while keeping {reserve} SOL available for wallet activity.";
/**
 * WHEN JitoSOL IS THE BEST OPTION (stakingOptionChoice, 2026-12-11): the staking card suggests swapping the idle SOL
 * for JitoSOL instead of a native stake. Reviewed by Ashot 2026-12-11 ("looks good").
 * {amount}=SOL to swap, {apy}=JitoSOL's live APY %, {reserve}=fee reserve SOL.
 */
/** The staking card for a liquid staking token, by its name (2026-12-14: JitoSOL or JupSOL, whichever is chosen). */
export const stakingLstTitle = (symbol: string): string => `Stake SOL with ${symbol}`;
export const SUGGESTION_STAKING_LST_TITLE = stakingLstTitle("JitoSOL");
/**
 * EXIT CARD — a held mSOL, bSOL or JupSOL (none passed our safety review), 2026-12-11 (lstExitSuggestion). Convert the
 * whole position to SOL; keeping it is the Dismiss menu, labelled Keep. Reviewed by Ashot 2026-12-11 (he removed the
 * "After converting" fact and shortened the Safety review tooltip).
 */
export const LST_EXIT_CATEGORY_TITLE = "Convert to SOL";
/**
 * A Meteora LP row's APY cell: its unclaimed fees instead of an APY (decision 2026-12-11) — the amount and an info icon
 * whose hover says "Unclaimed fees" (Ashot's words, 2026-12-11; no label under the amount).
 * AMENDED 2026-12-15 (orcaExecutionDecision): an Orca Whirlpool row shows the same figure, the same way.
 */
export const LP_UNCLAIMED_FEES_INFO = "Unclaimed fees";
/**
 * A Hubble loan's row (hubble.ts, 2026-12-14): what the loan costs a year, on the grey line with the debt it applies
 * to ("190.5 USDH debt · 15% a year"), with no info icon (Ashot, 2026-12-14). NOT in the APY column — a loan earns
 * nothing, so its APY stays "—" (Ashot, 2026-12-14). New wording — for Ashot's review.
 */
export const borrowCostText = (pct: number) => `${Number(pct.toFixed(2))}% a year`;
/**
 * METEORA WITHDRAW — a Meteora DLMM or DAMM v2 position's row (2026-12-11; meteoraExecutionDecision). Ashot chose the
 * word "Withdraw" (as on the other yield rows) and a PERCENTAGE of the position (25% / 50% / 75% / Max). Max also
 * collects the unclaimed fees and closes the position. Reviewed and approved by Ashot 2026-12-14 (the wording below).
 */
export const METEORA_WITHDRAW_LABEL = "Withdraw";
export const meteoraWithdrawTitle = (pair: string): string => `Withdraw from ${pair}`;
export const meteoraWithdrawDescription = (pair: string): string => `Take liquidity out of your ${pair} position on Meteora. You get both tokens back.`;
export const meteoraAvailableText = (amount: string): string => `Available: ${amount}`;
export const METEORA_PERCENT_CHOICES: ReadonlyArray<{ bps: number; label: string }> = [
  { bps: 2_500, label: "25%" }, { bps: 5_000, label: "50%" }, { bps: 7_500, label: "75%" }, { bps: 10_000, label: "Max" },
];
export const meteoraPercentAccessibleName = (label: string): string => (label === "Max" ? "Withdraw everything" : `Withdraw ${label}`);
export const meteoraEstimateText = (tokens: string): string => `You receive ~${tokens}`;
export const METEORA_INVALID_PERCENT = "Enter a percentage from 0.01 to 100.";
export const METEORA_REVIEW_TITLE = "Review Withdrawal";
/** One card per token on the review (Ashot, 2026-12-11): "SOL you receive", "USDC you receive". */
export const meteoraReceiveLabel = (symbol: string): string => `${symbol} you receive`;
export const METEORA_POSITION_LABEL = "Position";
export const METEORA_POSITION_CLOSES = "Closes";
export const METEORA_POSITION_STAYS = "Stays open";
export const METEORA_DEPOSIT_BACK_LABEL = "Position deposit returned";
export const METEORA_PREPARING = "Preparing";
export const meteoraAwaitingWallet = (i: number, n: number): string => (n > 1 ? `Approve ${i} of ${n} in your wallet` : "Approve in your wallet");
export const METEORA_CONFIRMING = "Confirming";
export const METEORA_DONE_TITLE = "Withdrawal Completed";
export const METEORA_DONE_LABEL = "You withdrew";
export const METEORA_DONE_BODY = "The tokens are back in your wallet.";
export const METEORA_VIEW_TRANSACTION = "View on Solscan";
/** Declined in the wallet: the end screen every flow uses — its title, the shared sentence, and back to the review. */
export const METEORA_DECLINED_TITLE = "Withdrawal Canceled";
export const METEORA_REVIEW_AGAIN_LABEL = "Review Withdrawal";
export const METEORA_CHAIN_FAILED = "The withdrawal didn't go through. Your position is unchanged; the network fee was charged.";
export const METEORA_STILL_CONFIRMING = "Still confirming. It may still go through — check it on Solscan.";
export const meteoraPartlyDone = (done: number, total: number): string => `Only ${done} of ${total} transactions went through. The rest of the position stays open.`;
export const METEORA_DEMO_APPROVE_DISABLED = "Approving is not available in Demo Mode.";
export const METEORA_NO_WALLET = { heading: "Wallet not connected", body: "Reconnect your wallet to withdraw." } as const;
export const METEORA_PLAN_NOTICE: Readonly<Record<"disabled" | "no_position" | "locked" | "too_many_transactions" | "unavailable" | "check_failed", { heading: string; body: string }>> = {
  disabled: { heading: "Withdraw isn't available right now", body: "In-app withdrawals from Meteora are switched off. You can withdraw on Meteora's own site." },
  no_position: { heading: "Position not found", body: "We couldn't find this position in your wallet. Refresh the dashboard and try again." },
  locked: { heading: "Part of this position is locked", body: "Some of its liquidity is locked or still vesting, so it can't be withdrawn in full. Try a smaller percentage." },
  too_many_transactions: { heading: "Too large for one withdrawal", body: "This position spans too wide a range to withdraw in one go here. Try a smaller percentage." },
  unavailable: { heading: "Withdrawal unavailable", body: "We couldn't prepare this withdrawal right now. Try again in a moment." },
  check_failed: { heading: "Withdrawal not sent", body: "We couldn't verify this withdrawal, so we didn't send it to your wallet." },
};
/**
 * HUBBLE REPAY / WITHDRAW / CLOSE — a Hubble loan's row (2026-12-15; hubbleDecision AMENDED 2026-12-15). Repay pays back
 * USDH (any USDH the wallet lacks is converted from its USDC 1:1 through Hubble's own converter, in the same
 * transaction); Withdraw takes ALL the collateral back, and only when nothing is owed; Close does both at once (what the
 * Hubble exit card ends in). Manage stays in the row's menu, for anything else on Hubble's own site.
 * NEW WORDING — for Ashot's review (2026-12-15).
 */
export const HUBBLE_REPAY_LABEL = "Repay";
export const HUBBLE_WITHDRAW_LABEL = "Withdraw";
export const HUBBLE_CLOSE_LABEL = "Close Loan";
/** The row's Withdraw while the loan still has debt: shown, greyed, with this reason. */
export const HUBBLE_WITHDRAW_HAS_DEBT_REASON = "Repay the debt first";
export const HUBBLE_WITHDRAW_NOTHING_REASON = "Nothing to withdraw";
/** Why a USDC lending row's Deposit is greyed: less than 1 USDC in the wallet (LEND_ENTRY_MIN_RAW). Ashot, 2026-12-21. */
export const LEND_DEPOSIT_MIN_WALLET_REASON = "Needs at least 1 USDC in your wallet";
export const hubbleRepayAccessibleName = (symbol: string): string => `Repay the ${symbol} loan (Hubble)`;
export const hubbleWithdrawAccessibleName = (what: string): string => `Withdraw ${what} (Hubble)`;
export const HUBBLE_ACTION_TITLE: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "Repay Hubble Loan", withdraw: "Withdraw from Hubble", close: "Close Hubble Loan",
};
export const HUBBLE_REPAY_DESCRIPTION = "Pay back the USDH you borrowed on Hubble. If you don't hold enough USDH, the rest is converted from your USDC at 1:1 in the same transaction.";
export const HUBBLE_WITHDRAW_DESCRIPTION = "Nothing is owed on this loan, so all of your collateral can come back to your wallet in one transaction.";
export const HUBBLE_CLOSE_DESCRIPTION = "Repay the whole debt and take all of your collateral back, in one transaction. Any USDH you're short is converted from your USDC at 1:1.";
export const hubbleOwedText = (usdh: string): string => `Owed: ${usdh} USDH`;
export const HUBBLE_REPAY_MAX_ACCESSIBLE_NAME = "Repay everything owed";
/** Under the amount: what pays for it — "Paid with 150.00 USDH + 40.50 USDC". */
export const hubblePaidWithText = (parts: readonly string[]): string => `Paid with ${parts.join(" + ")}`;
export const HUBBLE_NOT_ENOUGH_FUNDS = "Not enough USDH or USDC in your wallet.";
export const HUBBLE_OVER_DEBT = "That's more than you owe. Max repays all of it.";
export const HUBBLE_INVALID_AMOUNT = "Enter an amount of USDH.";
/** The withdraw / close screens, before the plan: what the loan holds, and the debt a close repays. */
export const HUBBLE_HOLDS_LABEL = "Collateral";
export const HUBBLE_DEBT_LABEL = "Debt";
export const HUBBLE_DEBT_BUFFER_NOTE = "A little extra is sent to cover interest added before it lands; anything unused stays in your wallet.";
export const HUBBLE_REVIEW_TITLE: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "Review Repayment", withdraw: "Review Withdrawal", close: "Review Loan Closing",
};
export const HUBBLE_REPAY_AMOUNT_LABEL = "You repay";
export const HUBBLE_FROM_USDH_LABEL = "From your USDH";
export const HUBBLE_FROM_USDC_LABEL = "Converted from your USDC";
export const HUBBLE_CONVERSION_FEE_LABEL = "Conversion fee";
export const HUBBLE_DEBT_AFTER_LABEL = "Debt after";
export const HUBBLE_DEBT_PAID_OFF = "Paid off";
export const hubbleGetBackLabel = (symbol: string): string => `${symbol} you get back`;
/**
 * The review, when USDC is converted and the repay carries the small buffer: what may stay in the wallet as USDH.
 * NEW WORDING — for Ashot's review (2026-12-15, review finding 6).
 */
export const HUBBLE_LEFTOVER_LABEL = "Left in your wallet";
export const hubbleLeftoverText = (usdh: string): string => `Up to ${usdh} USDH`;
export const HUBBLE_PREPARING = "Preparing";
export const HUBBLE_AWAITING_WALLET = "Approve in your wallet";
export const HUBBLE_CONFIRMING = "Confirming";
export const HUBBLE_DONE_TITLE: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "Repayment Completed", withdraw: "Withdrawal Completed", close: "Loan Closed",
};
export const HUBBLE_DONE_LABEL: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "You repaid", withdraw: "You withdrew", close: "You repaid the loan and got back",
};
export const HUBBLE_DONE_BODY: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "Any USDH not needed stays in your wallet.", withdraw: "The tokens are back in your wallet.", close: "The loan is paid off and the tokens are back in your wallet.",
};
export const HUBBLE_VIEW_TRANSACTION = "View on Solscan";
export const HUBBLE_DECLINED_TITLE: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "Repayment Canceled", withdraw: "Withdrawal Canceled", close: "Loan Closing Canceled",
};
export const HUBBLE_NOT_SENT_TITLE: Readonly<Record<"repay" | "withdraw" | "close", string>> = {
  repay: "Your Repayment Wasn't Sent", withdraw: "Your Withdrawal Wasn't Sent", close: "Your Loan Closing Wasn't Sent",
};
export const HUBBLE_NOT_SENT_DESC = "Your wallet couldn't send it, so nothing moved. Try again.";
export const HUBBLE_CHAIN_FAILED = "It didn't go through. Your loan is unchanged; the network fee was charged.";
export const HUBBLE_EXPIRED = "It expired before it went through. Nothing moved and no fee was charged. Try again.";
export const HUBBLE_STILL_CONFIRMING = "Still confirming. It may still go through — check it on Solscan.";
export const HUBBLE_DEMO_APPROVE_DISABLED = "Approving is not available in Demo Mode.";
export const HUBBLE_NO_WALLET = { heading: "Wallet not connected", body: "Reconnect your wallet to continue." } as const;
export type HubbleNoticeKey =
  | "disabled" | "no_position" | "has_debt" | "no_debt" | "no_collateral" | "not_enough_funds" | "conversion_unavailable"
  | "conversion_capacity" | "paused" | "too_many_tokens" | "simulation_failed" | "unavailable" | "check_failed";
export const HUBBLE_PLAN_NOTICE: Readonly<Record<HubbleNoticeKey, { heading: string; body: string }>> = {
  disabled: { heading: "Not available right now", body: "Repaying and withdrawing on Hubble in the app are switched off. You can do it on Hubble's own site." },
  no_position: { heading: "Loan not found", body: "We couldn't find this loan in your wallet. Refresh the dashboard and try again." },
  has_debt: { heading: "Repay the debt first", body: "Something is still owed on this loan, so the collateral can't all come out yet." },
  no_debt: { heading: "Nothing owed", body: "This loan has no debt left. Withdraw takes your collateral back." },
  no_collateral: { heading: "Nothing to withdraw", body: "This loan holds no collateral." },
  // AMENDED 2026-12-15 (review finding 4) — NEW WORDING, for Ashot's review: only the wallet's main (associated) USDH and
  // USDC accounts can pay, which the dashboard's totals can't tell apart.
  not_enough_funds: { heading: "Not enough USDH or USDC", body: "Your wallet doesn't hold enough USDH and USDC together to cover this. Only your wallet's main USDH and USDC accounts can be used. Add USDH or USDC, or repay less." },
  conversion_unavailable: { heading: "USDC can't be converted right now", body: "Hubble's USDC converter is switched off, so only the USDH in your wallet can be used." },
  conversion_capacity: { heading: "USDC can't be converted right now", body: "Hubble's USDC converter is full, so only the USDH in your wallet can be used." },
  paused: { heading: "Hubble is paused", body: "Hubble has paused repayments and withdrawals. Try again later." },
  too_many_tokens: { heading: "Too many tokens for one go", body: "This loan holds too many tokens to withdraw in one transaction here. You can withdraw on Hubble's own site." },
  // NEW WORDING — for Ashot's review (2026-12-15, review finding 2): Hubble refused it when we tried it out first,
  // e.g. a collateral token whose price Hubble no longer updates.
  simulation_failed: { heading: "Hubble can't do this right now", body: "One of the loan's tokens may no longer have a price on Hubble." },
  unavailable: { heading: "Couldn't prepare it", body: "We couldn't prepare this right now. Nothing moved. Try again in a moment." },
  check_failed: { heading: "Not sent", body: "We couldn't verify the transaction, so we didn't send it to your wallet." },
};
/*
 * HUBBLE EXIT CARD (2026-12-15, hubbleExitSuggestion; hubbleDecision AMENDED 2026-12-15) — one card per Hubble loan on
 * the Smith AI rail, built like the Meteora exit card (the Keep menu beside the action). With debt: close the loan (repay
 * all + withdraw all, one transaction). With no debt left: withdraw all the collateral. Hubble has no safety score, so
 * the Safety review fact says "Not reviewed", never a rating.
 * NEW WORDING — for Ashot's review (2026-12-15).
 * AMENDED 2026-12-15 (Ashot: "show 4.05, wording approved"; hubbleRubricV1Assessment): Hubble is now reviewed — 4.05,
 * not passed. The Safety review fact shows "4.05 / 10" · "Not passed" (as on the LST and Meteora cards), never "Not
 * reviewed"; its tooltip is the review's approved one (approved 2026-12-15).
 */
export const HUBBLE_EXIT_CATEGORY_TITLE = "Leave Hubble";
/* AMENDED 2026-12-15: was "…and Hubble hasn't been through our safety review." Hubble is now reviewed (4.05, not passed).
   NEW WORDING, for Ashot's review — in the Meteora exit card's pattern (METEORA_EXIT_DEFAULT_REASON). */
export const HUBBLE_EXIT_DEFAULT_REASON = "You have a loan on Hubble, and Hubble didn’t pass our safety review.";
export const HUBBLE_EXIT_CLOSE_TITLE = "Close your Hubble loan";
/** A repaid loan's card: named after its collateral ("SOL", "SOL/mSOL"), or "collateral" when the row has no one name. */
export const hubbleExitWithdrawTitle = (symbol: string): string =>
  symbol === "Collateral" ? "Withdraw your collateral from Hubble" : `Withdraw your ${symbol} from Hubble`;
/** "15" → "15%", "1.25" → "1.25%". */
export const hubbleExitRateText = (pct: number): string => `${pct.toLocaleString("en-US", { maximumFractionDigits: 2 })}% a year`;
/** Why, and what comes back. The rate is left out when it could not be read. */
export const hubbleExitCloseDescription = (owed: string, collateral: string, ratePct: number | null): string =>
  `${ratePct != null ? `Your Hubble loan costs ${hubbleExitRateText(ratePct)}. ` : ""}Repay the ${owed} USDH you owe and get your ${collateral} back, in one transaction.`;
export const hubbleExitWithdrawDescription = (collateral: string): string =>
  `Nothing is owed on this Hubble loan, but your ${collateral} is still deposited there, earning nothing. Withdraw all of it back to your wallet in one transaction.`;
export const hubbleExitCloseImpact = (owed: string, collateral: string): string => `Repay ${owed} USDH, get back ${collateral}`;
export const hubbleExitWithdrawImpact = (collateral: string): string => `Withdraw ${collateral}`;
/**
 * The Safety review fact's tooltip (value: lstExitScoreValue(4.05), subValue LST_EXIT_NOT_PASSED). APPROVED by Ashot
 * 2026-12-15 ("show 4.05, wording approved") — verbatim from the review's rows_final.json → tooltip.
 * AMENDED 2026-12-15: was "Hubble hasn't been through our safety review, so we never suggest adding to it."
 */
export const HUBBLE_EXIT_SAFETY_TOOLTIP =
  "Hubble’s audits predate the code now running, which isn’t public. A small council can change the terms of existing loans with no delay, and use has fallen about 97% since 2022.";
export const HUBBLE_EXIT_WALLET_NOTE = "You approve it in your own wallet.";
/** The collateral-only card's action (a loan with debt uses HUBBLE_CLOSE_LABEL, "Close Loan"). */
export const HUBBLE_EXIT_WITHDRAW_LABEL = "Withdraw All";
export const HUBBLE_EXIT_KEEP_ACCESSIBLE_NAME =
  "Keep your Hubble loan: choose for how long. The suggestion returns earlier if the loan changes.";
export const hubbleExitKeepItemName = (duration: string | null): string =>
  duration == null ? "Keep your Hubble loan until it changes" : `Keep your Hubble loan for ${duration}`;
export const LP_UNCLAIMED_FEES_ARIA = "About this amount";
export const LST_EXIT_DEFAULT_REASON = "You hold a liquid staking token that didn’t pass our safety review.";
export const lstExitTitle = (symbol: string): string => `Convert ${symbol} to SOL`;
// "You can also keep it." removed (Ashot, 2026-12-12); the score removed from the text (Ashot, 2026-12-15) — the card's
// Safety review fact still shows it.
export const lstExitDescription = (symbol: string): string =>
  `${symbol} didn’t pass our safety review. Convert it to SOL so it can be staked with an option that passed.`;
export const lstExitImpact = (tokens: string, symbol: string): string => `Convert ${tokens} ${symbol}`;
export const LST_EXIT_HOLD_LABEL = "You hold";
export const LST_EXIT_SAFETY_LABEL = "Safety review";
export const LST_EXIT_NOT_PASSED = "Not passed";
export const lstExitScoreValue = (score: number): string => `${score.toFixed(2)} / 10`;
export const LST_EXIT_APY_LABEL = "Current APY";
/**
 * The Safety review fact's tooltip: the main reason, SHORT (Ashot, 2026-12-11: "should be much shorter"). mSOL is Ashot's
 * own wording; bSOL and JupSOL were drafted in the same style from the Vetting page's reasons — approved by Ashot
 * 2026-12-11 ("yes, both are good").
 * AMENDED 2026-12-14 (stakingVettingReview20261214): bSOL's reason is redrawn from its re-review (the upgrade multisig is
 * now proven; a single key runs the pool) — taken from Ashot's own Vetting reason, 2026-12-14. JupSOL passed and has no exit card.
 */
/*
 * SANCTUM PART 2 — exit cards for held Sanctum-list tokens (Ashot, 2026-12-14: "One card per token"). A list token has
 * no review of its own: it is reviewed in its program's group (Vetting page group rows). INF has its own row; stSOL has
 * none and no longer earns rewards (Lido unstaked nearly all of it). NEW WORDING, for Ashot's review — the tooltips are
 * shortened from his own Vetting texts.
 */
/* AMENDED 2026-12-15 (Ashot): group description reworded — no score in the text (the card's Safety review fact shows it). */
export const lstExitGroupDescription = (symbol: string, groupPhrase: string): string =>
  `${symbol} was assessed as part of ${groupPhrase}, which didn’t pass our safety review. After converting, you can stake your SOL with an option that passed its own review.`;
export const LST_EXIT_GROUP_NAME: Readonly<Record<"sanctumValidatorGroup" | "sanctumMultiGroup" | "stakePoolGroup", string>> = {
  sanctumValidatorGroup: "Sanctum’s validator token group",
  sanctumMultiGroup: "Sanctum’s multi-validator token group",
  stakePoolGroup: "the independent stake-pool token group",
};
export const LST_EXIT_GROUP_SAFETY_TOOLTIP: Readonly<Record<"sanctumValidatorGroup" | "sanctumMultiGroup" | "stakePoolGroup" | "inf", string>> = {
  sanctumValidatorGroup: "dfdvSOL, the group’s largest token, has a short track record and relies on one validator. A single key can move stake for 160 pools.",
  sanctumMultiGroup: "41 of the 42 pools each stake with a single validator, and Jupiter could fill a single definSOL sale of only about $2.5 million.",
  stakePoolGroup: "A single Binance key manages the BNSOL pool, about 75% of its stake is with one validator, and Binance’s documentation omits the 10% commission.",
  inf: "We couldn’t reproduce INF’s deployed program from its published source, and INF carries the risks of every token it holds.",
};
/*
 * AMENDED 2026-12-15 (Ashot): reworded; the withdrawal-site sentence removed.
 * AMENDED 2026-12-18 (owner decision, stSOL exit item 1 "SHOW THE GAP", Ashot in chat: "yes"): was
 *   "Lido ended Solana staking in 2023, and stSOL now earns almost no staking rewards. Once you convert to SOL, you can stake it again to earn rewards."
 * Now one of three texts, chosen by stsolExitDescription: with the live gap to Lido's backing; or — when the backing could
 * not be read (never an old number) — the same text without the percentage; or — when it was read and there is no gap
 * of 1% or more — without the comparison (added in review, 2026-12-18).
 */
/**
 * The owner's own words (2026-12-18, second version). `pct` is the live gap to Lido's backing, a whole number
 * (stsolBackingGap). AMENDED 2026-12-18 (Ashot: "update the modal description … to: …"): was "Lido ended Solana staking
 * in 2023, and stSOL no longer earns rewards. Withdrawals from Lido don’t work right now, so the only way out is to sell,
 * which gets about {pct}% less SOL than backs your stSOL. You can keep it at no cost, but it won’t earn anything."
 */
export const lstExitStsolDescriptionWithGap = (pct: string): string =>
  `stSOL no longer earns rewards, and Lido withdrawals are currently unavailable. If you convert now, you’ll receive about ${pct}% less SOL than backs your stSOL.`;
/**
 * APPROVED by the owner 2026-12-18 ("wording is good"; was NEW WORDING for his review). The no-figure version the decision refers to (brief.md, "If the backing
 * read fails"): shown when Lido's backing could not be read. Referenced in the decision, not shown to him word for word.
 */
export const LST_EXIT_STSOL_DESCRIPTION =
  "stSOL no longer earns rewards, and Lido withdrawals are currently unavailable. If you convert now, you’ll receive less SOL than backs your stSOL.";
/**
 * APPROVED by the owner 2026-12-18 ("wording is good"; was NEW WORDING for his review). The card text when Lido's backing AND the prices were read, but the
 * market is under 1% below the backing, or at or above it: no percentage, and no "for less SOL than backs your stSOL",
 * which would then not be true (found in review, 2026-12-18; not shown to him). It cannot happen today (about 14%).
 */
export const LST_EXIT_STSOL_DESCRIPTION_NO_GAP =
  "stSOL no longer earns rewards, and Lido withdrawals are currently unavailable.";
/**
 * The card text: with the gap when there is one; without the comparison when the gap was measured and there is none;
 * else (the backing or a price could not be read) without the percentage.
 */
export const stsolExitDescription = (gap: string | "no_gap" | "not_measured"): string =>
  gap === "not_measured" ? LST_EXIT_STSOL_DESCRIPTION : gap === "no_gap" ? LST_EXIT_STSOL_DESCRIPTION_NO_GAP : lstExitStsolDescriptionWithGap(gap);
/**
 * The card's figure and the swap review's row, stSOL only (2026-12-18). APPROVED by the owner 2026-12-18 as shown:
 * card "Below Lido's backing: about {pct}%", review "Below Lido's backing — about {pct}% ({solLost} SOL)" — a fact about
 * the market, not a second cost beside "Total cost". Hidden when the backing could not be read.
 * AMENDED 2026-12-18 (Ashot: "instead of about 14% show ~14%", and in the review "~14% (~0.199 SOL)"): was "about {pct}%"
 * and "about {pct}% ({solLost} SOL)".
 */
export const STSOL_BACKING_GAP_LABEL = "Below Lido’s backing";
export const stsolBackingGapValue = (pct: string): string => `~${pct}%`;
export const stsolBackingGapReviewValue = (pct: string, solLost: string): string => `~${pct}% (~${solLost} SOL)`;
/** APPROVED by the owner 2026-12-18 ("wording is good"; was NEW WORDING for his review). The card figure's tooltip, from brief.md (not shown to him word for word). */
export const stsolBackingGapTooltip = (backing: string, market: string): string =>
  `Lido’s records say each stSOL is backed by ${backing} SOL. Selling gets about ${market} SOL for each.`;
export const LST_EXIT_NOT_REVIEWED = "Not reviewed";
export const LST_EXIT_SAFETY_TOOLTIP: Readonly<Record<"msol" | "bsol", string>> = {
  msol: "A delegation bug cost ~37,000 SOL in missed rewards, with no published postmortem. Our 50,000 mSOL exit test found no viable route. We verified the 0% rewards fee on-chain.",
  bsol: "A single key can raise the pool’s fee to 100% of staking rewards and change deposit fees immediately. The pool takes 5% of staking rewards, while its fee page lists 0%.",
};
/*
 * METEORA ADD (2026-12-12) — wording Reviewed and approved by Ashot 2026-12-14. Add to a position the wallet already holds, keeping its
 * range; spare funds only; label "Add" (Ashot).
 */
export const METEORA_ADD_LABEL = "Add";
export const meteoraAddTitle = (pair: string): string => `Add to ${pair}`;
export const meteoraAddDescription = (pair: string): string =>
  `Add to your ${pair} position on Meteora. It keeps its price range, so the second amount follows from the first.`;
export const meteoraAddOneSide = (symbol: string): string =>
  `Today’s price is outside this position’s range, so only ${symbol} can go in.`;
export const meteoraAddAvailable = (amount: string, symbol: string): string => `Available: ${amount} ${symbol}`;
export const METEORA_ADD_SPARE_TOOLTIP = "What you can spare: USDC above your Safety Buffer, and SOL less the 0.1 SOL kept for fees.";
export const meteoraAddOverLimit = (symbol: string): string => `That needs more ${symbol} than you can spare.`;
export const meteoraAddNoneSpare = (symbol: string): string => `You have no ${symbol} to spare.`;
/** Why a token isn't spare (Ashot, 2026-12-12: "That amount is too small" was the wrong reason). */
export const meteoraAddSpareReason = (symbol: string): string =>
  symbol === "USDC" ? "Only USDC above your Safety Buffer counts." : symbol === "SOL" ? "0.1 SOL always stays in your wallet for fees." : "";
export const meteoraAddNothingSpare = (missing: string, sides: "both" | "one", other: string): { heading: string; body: string } => ({
  heading: `No ${missing} to spare`,
  body: [sides === "both" ? `This position takes both ${missing} and ${other} right now, and you have no ${missing} to spare.` : `Only ${missing} can go in right now, and you have none to spare.`, meteoraAddSpareReason(missing)].filter(Boolean).join(" "),
});
export const METEORA_ADD_QUOTING = "Updating amount"; // Ashot, 2026-12-12
/** Under the fields: the two amounts together, in dollars (Ashot, 2026-12-12: "Total ≈ $856.19", default text colour). */
export const meteoraAddTotal = (usd: string): string => `Total ≈ ${usd}`;
/** Quick amounts, as on Withdraw (Ashot, 2026-12-12): a share of Max — the most you can spare. */
export const METEORA_ADD_PERCENT_CHOICES: ReadonlyArray<{ label: string; pct: number }> = [{ label: "25%", pct: 25 }, { label: "50%", pct: 50 }, { label: "75%", pct: 75 }]; // 75% added (Ashot, 2026-12-12)
export const METEORA_ADD_REVIEW_TITLE = "Review Add";
export const meteoraAddYouAdd = (symbol: string): string => `${symbol} you add`;
export const METEORA_ADD_RANGE_LABEL = "Price range";
export const METEORA_ADD_RANGE_VALUE = "Unchanged";
export const METEORA_ADD_DONE_TITLE = "Liquidity Added";
export const METEORA_ADD_DONE_LABEL = "You added";
export const meteoraAddDoneBody = (pair: string): string => `Your ${pair} position on Meteora now holds more.`;
export const METEORA_ADD_DECLINED_TITLE = "Add Canceled";
export const METEORA_ADD_NOT_SENT_TITLE = "Your Add Wasn’t Sent";
export const METEORA_ADD_NOT_SENT_DESC = "No transaction was submitted. Your funds haven’t moved. Please try again.";
export const METEORA_ADD_CHAIN_FAILED = "The add didn’t go through. Your tokens are still in your wallet; the network fee was charged.";
export const METEORA_ADD_NOTICE: Readonly<Record<"disabled" | "no_position" | "over_limit" | "wrong_side" | "nothing_to_add" | "unavailable" | "check_failed" | "no_wallet", { heading: string; body: string }>> = {
  disabled: { heading: "Add isn’t available right now", body: "In-app adding to Meteora is switched off. You can add on Meteora’s own site." },
  no_position: { heading: "Position not found", body: "We couldn’t find this position in your wallet. Refresh the dashboard and try again." },
  over_limit: { heading: "More than you can spare", body: "That amount needs more than your spare funds. Try a smaller amount, or Max." },
  wrong_side: { heading: "Only one token can go in", body: "Today’s price is outside this position’s range. Enter the other token instead." },
  nothing_to_add: { heading: "Nothing to add", body: "That amount is too small to add. Try a larger amount." },
  unavailable: { heading: "Add unavailable", body: "We couldn’t prepare this right now. Try again in a moment." },
  check_failed: { heading: "Add not sent", body: "We couldn’t verify this add, so we didn’t send it to your wallet." },
  no_wallet: { heading: "Connect your wallet", body: "Connect the wallet that holds this position to add to it." },
};

/*
 * METEORA EXIT CARD (2026-12-12, meteoraExitSuggestion) — wording Reviewed and approved by Ashot 2026-12-14. Built like the LST exit card:
 * the same "You hold" / "Safety review" / "Not passed" facts and the same Keep menu.
 */
export const METEORA_EXIT_CATEGORY_TITLE = "Withdraw from Meteora";
export const METEORA_EXIT_DEFAULT_REASON = "You hold a Meteora liquidity position, and Meteora didn’t pass our safety review.";
export const meteoraExitTitle = (pair: string): string => `Withdraw ${pair} from Meteora`;
export const meteoraExitDescription = (pair: string, score: number): string =>
  `Meteora didn’t pass our safety review (${score.toFixed(2)} / 10). Withdraw your ${pair} position to get both tokens back in your wallet.`; // "You can also keep it." removed (Ashot, 2026-12-12)
export const meteoraExitImpact = (tokens: string): string => `Withdraw ${tokens}`;
/** The Safety review fact's tooltip, short, from the Vetting page's reason (as the LST ones are). */
export const METEORA_EXIT_SAFETY_TOOLTIP =
  "Liquidity pools carry impermanent-loss risk. We couldn’t verify who controls program upgrades, and the operator faces a class-action lawsuit.";
export const METEORA_EXIT_FEES_LABEL = "Unclaimed fees";
export const METEORA_EXIT_FEES_SUB = "Collected when you withdraw";
export const METEORA_EXIT_WALLET_NOTE = "You approve the withdrawal in your own wallet.";
export const METEORA_EXIT_WITHDRAW_LABEL = "Withdraw All";
export const meteoraExitKeepAccessibleName = (pair: string): string =>
  `Keep your ${pair} position on Meteora: choose for how long. The suggestion returns earlier if the position changes a lot.`;
export const LST_EXIT_WALLET_NOTE = "You approve the swap in your own wallet.";
export const LST_EXIT_CONVERT_LABEL = "Convert to SOL";
export const LST_EXIT_KEEP_LABEL = "Keep";
export const lstExitKeepAccessibleName = (symbol: string): string =>
  `Keep ${symbol}: choose for how long. The suggestion returns earlier if your holding changes a lot.`;
export const stakingLstDetail = (symbol: string): string =>
  `You have {amount} SOL available to stake. Swap it for ${symbol} to earn an estimated {apy}% APY, while keeping {reserve} SOL available for wallet activity. You can swap back to SOL at any time.`;
export const SUGGESTION_STAKING_LST_DETAIL = stakingLstDetail("JitoSOL");
export const STAKING_LST_TOKEN_LABEL = "Token";
/** Under the token's name: whose liquid staking it is. */
export const stakingLstTokenSub = (protocol: string): string => `${protocol} liquid staking`;
export const STAKING_LST_TOKEN_SUB = stakingLstTokenSub("Jito");
export const STAKING_SAFETY_LABEL = "Safety review";
export const stakingSafetyValue = (score: number): string => `${score.toFixed(2)} / 10`;
/** Why this option: how the choice was made, with the other option's figures when it had a live rate. */
/**
 * Why this option: how the choice was made, with native staking's figures, and (since JupSOL also passed, 2026-12-14) each
 * other liquid staking token that was weighed with a live rate — "JitoSOL: 5.9% APY, 7.08 / 10." New sentence for review.
 */
export const stakingLstChoiceTooltip = (
  nativeApyText: string | null,
  nativeScore: number,
  others: ReadonlyArray<{ symbol: string; apyText: string; score: number }> = [],
): string =>
  (nativeApyText != null
    ? `Chosen by weighing each option’s APY by its safety score. Native staking: ${nativeApyText}% APY, ${nativeScore.toFixed(2)} / 10.`
    : "Chosen by weighing each option’s APY by its safety score. Native staking’s live rate isn’t available right now.")
  + others.map((o) => ` ${o.symbol}: ${o.apyText}% APY, ${o.score.toFixed(2)} / 10.`).join("");
export const STAKING_LST_EXIT_LABEL = "Exit";
export const STAKING_LST_EXIT_VALUE = "Any time";
export const stakingLstExitTooltip = (symbol: string): string => `Swap ${symbol} back to SOL whenever you like. There is no unstaking wait.`;
export const STAKING_LST_EXIT_TOOLTIP = stakingLstExitTooltip("JitoSOL");
export const STAKING_LST_WALLET_NOTE = "You approve the swap in your own wallet.";
export const STAKING_LST_CONTINUE_LABEL = "Stake";
export const SUGGESTION_POSITION_OPTIMIZATION_TITLE = "Review Yield Positions";
/* Step 20C — neutral description covering ALL trigger families (incl. shared underlying exposure). Never
 * implies a position is defective, and never an instruction to exit/switch/withdraw. */
export const SUGGESTION_POSITION_OPTIMIZATION_DESCRIPTION =
  "Some positions may be worth reviewing because of lower yields, concentration, or overlapping exposure to the same assets.";
/* Step 20C — review-oriented trigger wording + per-position reasons + APY display labels + limitations. */
export const SUGGESTION_PO_REASON_MISSING_APY = "Current APY data could not be verified for one or more supported positions. Review the flagged positions and confirm the latest yield information.";
export const SUGGESTION_PO_REASON_LOW_YIELD = "One or more positions have a verified, comparable APY below the review threshold. Review them to compare their current yield with other eligible options.";
export const SUGGESTION_PO_REASON_CONCENTRATION = "A single deployed position makes up a large share of your portfolio. Review it to assess its yield and concentration.";
export const SUGGESTION_PO_REASON_SHARED = "Multiple positions have exposure to the same underlying asset. Review them to understand your combined exposure and concentration.";
/* Position-specific card/modal copy when exactly ONE deployed position is flagged and its protocol has a
 * known display name — clearer than the generic wording. `{protocol}` / `{amount}` / `{share}` / `{count}`
 * are interpolated from real assessment data (never invented). Still review-only; no exit/switch/withdraw. */
export const SUGGESTION_PO_NAMED_TITLE = "Review Your {protocol} Position";
export const SUGGESTION_PO_NAMED_IMPACT = "Review {amount} in {protocol}";
export const SUGGESTION_PO_MULTI_IMPACT = "Review {amount} across {count} positions";
export const SUGGESTION_PO_NAMED_CONCENTRATION = "Your {protocol} position represents {share}% of your portfolio. Review whether you’re comfortable keeping this much in a single yield position.";
export const SUGGESTION_PO_NAMED_LOW_YIELD = "Your {protocol} position has a verified APY below the review threshold. Review whether its current yield still fits your plan.";
export const SUGGESTION_PO_NAMED_MISSING_APY = "We couldn’t verify a current APY for your {protocol} position. Review the latest yield information before relying on it.";
export const SUGGESTION_PO_NAMED_SHARED = "Your {protocol} position shares underlying exposure with other holdings. Review your combined exposure to the same asset.";
/* Low-yield single position — a "Compare" treatment naming the held asset + its actual sourced APY. {kind} is
 * "staking " for LST/native-stake positions, "" otherwise (never claims "staking" for a non-staking position). */
export const SUGGESTION_PO_LOW_TITLE = "Compare Your {asset} Yield";
export const SUGGESTION_PO_LOW_IMPACT = "Compare {amount} in {asset}";
export const SUGGESTION_PO_LOW_DESCRIPTION = "Your {asset} position currently earns {apy}% APY. Similar vetted {kind}options may offer a higher yield, so it may be worth comparing alternatives.";
/* Detailed modal-body explanation for a single concentrated position — shows the real numbers behind the flag.
 * {protocol}/{value}/{gross}/{share}/{threshold}/{pp} come from the assessment (position value, gross assets,
 * its share, the concentration threshold, and points above it). Never invented. */
export const SUGGESTION_PO_NAMED_CONCENTRATION_DETAIL = "Your {protocol} position is worth {value} out of your {gross} portfolio, so it represents {share}% of your assets. WealthSmith flags a single position when it reaches {threshold}% or more, so this position is {pp} percentage points above the review threshold.";
/* One position flagged for BOTH concentration AND missing APY → a combined body naming the held asset + its share. */
export const SUGGESTION_PO_CONCENTRATION_MISSING = "Your {asset} position represents {share}% of your portfolio, and we couldn’t verify its current APY. Review whether you’re comfortable with this level of concentration and check the latest yield information.";
/* Shared-underlying-exposure copy: multiple positions linked to ONE underlying asset (e.g. JitoSOL + mSOL → SOL).
 * {asset}/{members}/{linkword}/{share}/{amount}/{count} come from the exposure group + its members. Never invented. */
export const SUGGESTION_PO_SHARED_TITLE = "Review Your {asset} Exposure";
export const SUGGESTION_PO_SHARED_DESCRIPTION = "Your {members} positions are {linkword} linked to {asset}. Together, they represent {share}% of your portfolio. Review whether this matches your intended {asset} allocation.";
export const SUGGESTION_PO_SHARED_IMPACT = "Review {amount} across {count} {asset} positions";
/* When shared exposure fires ALONGSIDE other issues (concentration / missing APY / low yield), the heading stays
 * generic ("Review Yield Positions") and the body is assembled from these fragments over real assessment values. */
export const SUGGESTION_PO_MULTI_LEAD = "Your {members} positions represent {share}% of your portfolio.";
export const SUGGESTION_PO_MULTI_CONC = " {asset} alone accounts for {share}%";
export const SUGGESTION_PO_MULTI_CONC_APY = ", and we couldn’t verify its current APY";
export const SUGGESTION_PO_MULTI_REVIEW = " Review {both} positions to assess your {asset} exposure";
export const SUGGESTION_PO_MULTI_YIELD_MISSING = " and check the latest yield information";
export const SUGGESTION_PO_MULTI_YIELD_LOW = " and compare their current yields";
export const SUGGESTION_PO_POS_MISSING_APY = "Current APY data unavailable";
export const SUGGESTION_PO_POS_LOW_YIELD = "Fresh comparable APY below review threshold";
export const SUGGESTION_PO_POS_CONCENTRATION = "High single-position share";
export const SUGGESTION_PO_POS_SHARED = "Shared underlying exposure";
export const SUGGESTION_PO_APY_FRESHNESS_UNVERIFIED = "APY freshness unverified";
export const SUGGESTION_PO_APY_UNAVAILABLE = "Current APY unavailable";
export const SUGGESTION_PO_APY_STALE = "APY may be stale";
export const SUGGESTION_PO_APY_NO_COMPARISON = "Yield comparison not available";
export const SUGGESTION_PO_APY_NOT_APPLICABLE = "Not applicable";
export const SUGGESTION_PO_APY_UNRESOLVED = "Unable to verify";
export const SUGGESTION_PO_LIMIT_FRESHNESS = "APY freshness could not be verified for some positions.";
export const SUGGESTION_PO_LIMIT_NO_COMPARISON = "Yield comparison is not available for some position types.";
export const SUGGESTION_PO_LIMIT_EXPOSURE = "Shared-exposure grouping could not be evaluated for some positions.";
export const SUGGESTION_DCA_TITLE = "Review a DCA Plan";
export const SUGGESTION_DCA_DESCRIPTION =
  "Your crypto allocation is below target. You may be able to use future contributions to build exposure gradually.";
export const SUGGESTION_TRIM_TITLE = "Review Long-Tail Assets";
export const SUGGESTION_TRIM_DESCRIPTION =
  "Some non-core assets make up a meaningful share of your portfolio and may be worth reviewing.";
/* Step 19C — review-oriented Trim wording (never an instruction to sell/remove/consolidate). Trigger
 * explanations + transferability limitations for the canonical Trim review details. */
/* 24J — plain-language Trim card/modal body. Single form names the one non-core asset + its portfolio share;
 * the multi form aggregates. {asset}=symbol, {share}=portfolio %, {amount}=whole-dollar total. Review-only. */
export const SUGGESTION_TRIM_SINGLE_DESCRIPTION = "{asset} represents {share}% of your portfolio. Swap ${amount} to USDC to reduce non-core exposure.";
/* Single non-core asset that is currently frozen / non-transferable — never implies it can be moved; points the user to
 * check the position's status. {asset}=symbol, {share}=portfolio %. Uses a curly apostrophe to match codebase style. */
export const SUGGESTION_TRIM_FROZEN_SINGLE_DESCRIPTION = "{asset} represents {share}% of your portfolio, but the token is currently frozen and can’t be transferred. Review the position and check its status before taking action.";
export const SUGGESTION_TRIM_MULTI_DESCRIPTION = "Your non-core assets represent {share}% of your portfolio. Swap ${amount} to USDC to reduce non-core exposure.";
/* Small-position case (several tiny non-core holdings, below the aggregate-share threshold). {count}=spelled-out
 * number of small positions, {amount}=whole-dollar combined total. Framed as simplification, review-only. */
export const SUGGESTION_TRIM_SMALL_DESCRIPTION = "You have {count} small non-core positions worth ${amount} in total. Consider swapping them to USDC to simplify your portfolio.";
/* All-three-triggers case: one concentrated non-core asset plus several small ones. Breaks the aggregate share into the
 * concentrated leader + the combined smaller positions. {count}=total non-core (capitalized), {aggShare}=aggregate %,
 * {concAsset}=leader symbol, {concShare}=leader %, {smallCount}=spelled-out small count, {smallShare}=combined small %. */
export const SUGGESTION_TRIM_ALLTHREE_DESCRIPTION = "{count} non-core assets represent {aggShare}% of your portfolio. {concAsset} alone accounts for {concShare}%, while {smallCount} smaller positions add another {smallShare}%. Consider swapping them to USDC to reduce non-core exposure and simplify your portfolio.";
export const SUGGESTION_TRIM_REASON_AGGREGATE = "Non-core assets make up a meaningful share of your portfolio and may be worth reviewing.";
export const SUGGESTION_TRIM_REASON_CONCENTRATION = "A non-core token represents a meaningful share of your portfolio.";
export const SUGGESTION_TRIM_REASON_SMALL = "Several small non-core positions add complexity worth reviewing.";
export const SUGGESTION_TRIM_EXPLAIN_AGGREGATE = "Non-core holdings collectively exceed the review threshold.";
export const SUGGESTION_TRIM_EXPLAIN_CONCENTRATION = "One or more non-core holdings represent at least 10% of gross portfolio assets.";
export const SUGGESTION_TRIM_EXPLAIN_SMALL = "At least three non-core holdings are valued at $50 or less and total at least $100.";
export const SUGGESTION_TRIM_LIMIT_TRANSFER_UNAVAILABLE =
  "Some of these assets are not currently transferable. They are included because their market value affects portfolio concentration, not because WealthSmith determined they can be moved.";
export const SUGGESTION_TRIM_LIMIT_TRANSFER_UNRESOLVED =
  "Transferability could not be verified for some of these assets. WealthSmith has not treated them as available for an action.";
export const SUGGESTION_TRIM_LIMIT_TRANSFER_BOTH =
  "Some of these assets are not currently transferable and others could not be verified. They are included because their market value affects portfolio concentration — WealthSmith has not determined that any of them can be moved.";
export const SUGGESTIONS_UNAVAILABLE =
  "Strategy Steps need wallet value, goal settings, Safety Buffer, and allocation data before they can be shown.";
/**
 * AN ASSET HAS NO PRICE, SO THE PORTFOLIO CANNOT BE MEASURED (owner, 2026-12-29: "yes, build the full version, wording ok").
 * The Rebalance card shows greyed, with the reason as its Review button's tooltip — for the crypto / stablecoin Rebalance and
 * the PAXG sale alike. The old line above the cards ("Some assets are not priced yet, so suggestions may be incomplete.") is gone.
 * No percentage on the card: the share cannot be trusted while a value is missing.
 *
 * ENDING AMENDED 2026-12-31 (see rebalanceUnpricedNamedReason below): until then this sentence ended "…, so we can\u2019t size this
 * swap." The owner's new ending was given for the sentence that names the asset; the same ending applied by the builder here, so
 * the three sentences match — told to the owner 2026-12-31, not objected to.
 */
export const REBALANCE_UNPRICED_REASON = "Some of your assets have no price right now, so we can\u2019t measure your portfolio to size this swap.";
/**
 * APPROVED 2026-12-30 ("As you recommend" — wallet/verifiedTokenIdentity.ts, UNPRICED_ASSET_RECORD): the same tooltip NAMES the
 * asset when one can be named; the sentence above stays for when none can. `others`: how many more assets have no price.
 *
 * WORDING AMENDED 2026-12-31 (UNPRICED_ASSET_RECORD.wordingAmended20261231). As approved on 2026-12-30 the sentences ended
 * "…, so we can\u2019t size this swap." On the greyed PAXG card, whose action line reads GOLD_SALE_IMPACT_TEXT_NO_AMOUNT while the
 * hover named JUP, the owner: "but we are telling to swap paxg to usdc". Shown a proposal, the owner answered with the words now
 * used: "this JUP has no price right now, so we can\u2019t measure your portfolio to size this swap."
 */
export const rebalanceUnpricedNamedReason = (symbol: string, others: number): string =>
  others > 0
    ? `${symbol} and ${others} more have no price right now, so we can\u2019t measure your portfolio to size this swap.`
    : `${symbol} has no price right now, so we can\u2019t measure your portfolio to size this swap.`;
/**
 * REBALANCE_UNPRICED_RWA_DESCRIPTION (the greyed PAXG card's description while RWA is above its target) is declared in the stage 6
 * block since 2026-12-31, beside GOLD_SALE_IMPACT_TEXT_NO_AMOUNT: its sentence, as amended by the owner that day, names the
 * sale, and every sentence that does lives in that block (fixture RS-12).
 */
/** These two: APPROVED 2026-12-29 ("both texts ok"). The Crypto Only one did not change on 2026-12-31; the crypto / stablecoin one was amended that day (below). */
/**
 * Names no direction: the asset with no price may be the very one that decides it (review 2026-12-29).
 *
 * AMENDED 2026-12-31, LATER THAT DAY. Until then it read "Your allocation may be off target." and the card had no action line.
 * The owner was shown, as item 3 of three: "the ordinary grey Rebalance: I suggest giving it the same shape as the PAXG card you
 * just reworded: 'Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price.' + bold 'Swap
 * between crypto and stablecoins'. It names no direction, because the unpriced asset may be the one that decides it." The owner
 * answered: "1. Agree\n2. Agree\n3. Agree". The Review button's hover (REBALANCE_UNPRICED_REASON, rebalanceUnpricedNamedReason) did not change.
 */
export const REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION = "Your allocation may be off target. We\u2019ll suggest what to swap once all your assets have a price.";
/**
 * APPROVED 2026-12-31 (the same answer: "3. Agree"). The action line of that greyed card, in bold under the description, through
 * the same impact_text path as every Rebalance card's line. No direction and no amount. The crypto / stablecoin Rebalance is USDC
 * to SOL (from the wallet, or withdrawn from Kamino first) or SOL to USDC, so the line is true wherever that is the card that follows.
 * NOT SHOWN IN ONE STATE (corrected 2026-12-31, after review; this comment said "True of every card it stands in for"): with an RWA
 * target, while the RWA value itself is not known (PAXG with no price; or GLDx / XAUt0 with none, beside PAXG worth selling), the
 * prices may bring a PAXG sale in this card's place. The card then has its description alone (useRailSuggestions.ts, `paxgSaleMayFollow`).
 */
export const REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT = "Swap between crypto and stablecoins";
/**
 * Since 2026-12-31 (owner: "1. agree" — wallet/goldClass.ts, RWA_OFF_SALE_UNPRICED_RECORD) also the description of the Crypto Only
 * PAXG sale card that goes ahead while ANOTHER asset has no price, above GOLD_SALE_IMPACT_TEXT: the sentence states no share of a
 * portfolio whose value is not all known. The greyed card keeps it when the USDC itself has no price. Not a word changed.
 * (Later that day: a sale CUT BY THE 1% LIMIT reads GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION instead, and says why it is smaller.)
 */
export const REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION = "Your investment method is Crypto Only, but you hold PAXG.";
/** The two PAXG cards also carry an action line with no amount (owner, 2026-12-31): GOLD_SALE_IMPACT_TEXT_NO_AMOUNT (named REBALANCE_UNPRICED_RWA_IMPACT_TEXT until later that day), in the stage 6 block with the sale's other words. */
/** Real-wallet suggestion rail: header sub-copy + loading state. */
export const SUGGESTIONS_RAIL_DESC = "Personalized based on your plan.";
export const SUGGESTIONS_LOADING = "Preparing your suggestions…";
/** Loading card label — paired with the animated Smith AI symbol (like the
 *  first-open "Smith AI getting ready" beat). */
export const SUGGESTIONS_PREPARING = "Preparing your personalized suggestions";
export const SUGGESTION_COPY: Record<string, string> = {
  "suggestion.buffer.title": SUGGESTION_BUFFER_TITLE,
  "suggestion.buffer.description": SUGGESTION_BUFFER_DESCRIPTION,
  "suggestion.buffer.range.description": SUGGESTION_BUFFER_RANGE_DESCRIPTION,
  "suggestion.buffer.plan.description": SUGGESTION_BUFFER_PLAN_DESCRIPTION,
  "suggestion.buffer.nearly_funded.title": SUGGESTION_BUFFER_NEARLY_FUNDED_TITLE,
  "suggestion.buffer.nearly_funded.description": SUGGESTION_BUFFER_NEARLY_FUNDED_DESCRIPTION,
  "suggestion.buffer.unresolved.title": SUGGESTION_BUFFER_UNRESOLVED_TITLE,
  "suggestion.buffer.unresolved.description": SUGGESTION_BUFFER_UNRESOLVED_DESCRIPTION,
  "suggestion.buffer.target_unavailable.title": SUGGESTION_BUFFER_TARGET_UNAVAILABLE_TITLE,
  "suggestion.buffer.target_unavailable.description": SUGGESTION_BUFFER_TARGET_UNAVAILABLE_DESCRIPTION,
  "suggestion.buffer.coverage_unavailable.title": SUGGESTION_BUFFER_COVERAGE_UNAVAILABLE_TITLE,
  "suggestion.buffer.coverage_unavailable.description": SUGGESTION_BUFFER_COVERAGE_UNAVAILABLE_DESCRIPTION,
  "suggestion.rebalance.title": SUGGESTION_REBALANCE_TITLE,
  "suggestion.rebalance.crypto_overweight.description":
    SUGGESTION_REBALANCE_OVERWEIGHT_DESCRIPTION,
  "suggestion.rebalance.crypto_underweight.description":
    SUGGESTION_REBALANCE_UNDERWEIGHT_DESCRIPTION,
  "suggestion.rebalance.stables_to_crypto.full.description":
    SUGGESTION_REBALANCE_STABLES_FULL_DESCRIPTION,
  "suggestion.rebalance.stables_to_crypto.partial.description":
    SUGGESTION_REBALANCE_STABLES_PARTIAL_DESCRIPTION,
  "suggestion.rebalance.crypto_to_stables.full.description":
    SUGGESTION_REBALANCE_CRYPTO_FULL_DESCRIPTION,
  "suggestion.rebalance.crypto_to_stables.partial.description":
    SUGGESTION_REBALANCE_CRYPTO_PARTIAL_DESCRIPTION,
  "suggestion.on_track.title": SUGGESTION_ON_TRACK_TITLE,
  "suggestion.on_track.description": SUGGESTION_ON_TRACK_DESCRIPTION,
  "suggestion.on_track.description_with_rwa_target": SUGGESTION_ON_TRACK_DESCRIPTION_WITH_RWA_TARGET,
  // Contracted (Step 9A) — future categories, no trigger logic yet.
  "suggestion.capital_efficiency.title": SUGGESTION_CAPITAL_EFFICIENCY_TITLE,
  "suggestion.capital_efficiency.description": SUGGESTION_CAPITAL_EFFICIENCY_DESCRIPTION,
  "suggestion.staking.title": SUGGESTION_STAKING_TITLE,
  "suggestion.staking.description": SUGGESTION_STAKING_DESCRIPTION,
  "suggestion.position_optimization.title": SUGGESTION_POSITION_OPTIMIZATION_TITLE,
  "suggestion.position_optimization.description":
    SUGGESTION_POSITION_OPTIMIZATION_DESCRIPTION,
  "suggestion.dca.title": SUGGESTION_DCA_TITLE,
  "suggestion.dca.description": SUGGESTION_DCA_DESCRIPTION,
  "suggestion.trim.title": SUGGESTION_TRIM_TITLE,
  "suggestion.trim.description": SUGGESTION_TRIM_DESCRIPTION,
};

/** Smith AI Suggestions rail title + the Ask Smith AI explainer for when/how
 *  real-wallet suggestions appear (they are now live from the engine). */
export const REAL_WALLET_SUGGESTIONS_TITLE = "Smith AI Suggestions";
export const REAL_WALLET_SUGGESTIONS_DESC =
  "Suggestions appear once your wallet value, goal settings, Safety Buffer, and allocation data are available. They are generated by WealthSmith’s deterministic Suggestion Engine and shown in the Smith AI Suggestions section.";

/* ---------- Real Connected Wallet — product layout (live data) ----------
 * The real-wallet Dashboard and Portfolio reuse the SAME product layout as Demo
 * Mode, but every value is a live read-only wallet fact — never a fixture. Where
 * an input (pricing, projection/contribution logic, suggestion inputs) does not
 * exist yet, the SAME card shows a polished "unavailable" state instead of an
 * invented value. No USD value, APY, allocation %, projection, or suggestion is
 * invented (patterns/dashboard-layout.md — Real Connected Wallet Dashboard;
 * patterns/portfolio-overview.md — Real Connected Wallet Mode;
 * rules/financial-logic-boundaries.md). */

/** Unavailable-state copy shown inside product cards when an input is missing. */
export const PRICING_NOT_CONNECTED = "Pricing not connected";
export const ALLOCATION_NEEDS_PRICING = "Value-based allocation needs pricing data.";
export const PROJECTED_GROWTH_NEEDS =
  "Projected Growth needs pricing and contribution logic before it can be shown.";
/* Real-wallet Projected Growth — deterministic estimate + typed unavailable states
 * (rules/financial-logic-boundaries.md — Projected Growth). Modeled assumptions,
 * never expected returns/predictions/guarantees/advice. */
/** Projected Growth empty state (no plan / disconnected): shown under the illustrative disabled chart. */
export const PROJECTED_GROWTH_EMPTY_PROMPT =
  "Set your goal and timeline so Smith AI can generate a personalized projection.";
/** A goal is saved and the connected wallet is empty (owner, 2026-12-28: "yes, use this text for the empty wallet"). */
export const PROJECTED_GROWTH_EMPTY_WALLET = "Add funds to your wallet to see your projected growth.";
export const PROJECTED_GROWTH_NO_PRICING =
  "Projected Growth needs pricing data before it can be shown.";
export const PROJECTED_GROWTH_NO_CONTRIB =
  "Projected Growth needs a monthly contribution before it can be shown.";
export const PROJECTED_GROWTH_NO_HORIZON =
  "Projected Growth needs a time horizon before it can be shown.";
export const PROJECTED_GROWTH_NO_RISK =
  "Projected Growth needs a risk level before it can be shown.";
export const PROJECTED_GROWTH_ESTIMATE = "Projected Growth is an estimate, not a guarantee.";
export const PROJECTED_GROWTH_PARTIAL =
  "Some holdings aren’t priced yet — this projection covers only your priced assets.";
export const PG_LABEL_STARTING = "Starting value";
export const PG_LABEL_PROJECTED = "Projected value";
export const PG_LABEL_CONTRIBUTIONS = "Total contributions";
export const PG_LABEL_GROWTH = "Estimated growth";
export const PG_MODELED_RETURN_PREFIX = "Modeled annual return";
/* Projected Growth "how it's calculated" info popover (real-wallet dashboard).
   Values are injected from the projection result; nothing here is hardcoded. */
export const PG_INFO_ARIA = "How Projected Growth is calculated";
export const PG_INFO_INTRO =
  "This projection starts with your current priced wallet value and adds your planned monthly contribution over your selected timeline.";
export const PG_INFO_RETURN_PREFIX = "We use a";
export const PG_INFO_RETURN_MIDDLE = "modeled annual return because your risk level is";
export const PG_INFO_OVER = "Over this period:";
export const PG_INFO_CONTRIB_LABEL = "Planned contributions";
export const PG_INFO_GROWTH_LABEL = "Estimated growth";
export const PG_INFO_VALUE_LABEL = "Projected value";
export const PG_INFO_FOOTER = "This is a planning estimate, not a guarantee.";
/* Projected Growth info popover when no projection yet (e.g. wallet not connected). */
export const PG_INFO_UNAVAILABLE_INTRO =
  "Projected Growth shows a planning estimate based on your wallet value, monthly contribution, timeline, and selected risk level.";
export const PG_INFO_UNAVAILABLE_CONNECT =
  "Connect a wallet and complete your goal setup to see your projection.";
/** Approved buffer empty-state copy (patterns/dashboard-layout.md) — the target
 * is risk-based, so risk tolerance is a required input alongside expenses. */
export const SAFETY_BUFFER_NEEDS =
  "Add your monthly expenses and risk tolerance to see your safety buffer target.";
export const DETECTED_FROM_WALLET = "Detected from your connected wallet.";
export const REAL_WALLET_NONE_DETECTED = "None detected in this wallet.";

/** Financial Snapshot (real wallet) — two hero cards. */
export const FS_TOTAL_VALUE_LABEL = "Total Portfolio Value";
export const FS_TOTAL_VALUE_CAPTION = "Crypto + Stablecoins";
/** Trailing period for the Total Portfolio Value trend badge (value-weighted 24h change). */
export const FS_CHANGE_PERIOD = "today";
export const FS_NET_CONTRIB_LABEL = "Net Contributions";
/** Net-contributions caption — same for the sourced value and the $0 empty state. */
export const FS_NET_CONTRIB_ESTIMATE = "Invested over the last 12 months";
/** Net Contributions info icon — why manually added assets are not counted here. */
export const FS_NET_CONTRIB_INFO_ARIA = "About Net Contributions";
export const FS_NET_CONTRIB_MANUAL_NOTE =
  "Bitcoin and Ethereum are added manually, so we don\u2019t know when they were invested. " +
  "They count toward your Total Portfolio Value but are not included here.";

/** Projected Growth (real wallet) — section caption under the title. */
export const PG_CAPTION = "Modeled using your strategy settings over your selected timeline";

/** Safety Buffer (real wallet) — stablecoin reserve vs monthly expenses. */
export const SAFETY_BUFFER_CAPTION =
  "Stablecoin reserve covering 1–6 months of expenses before any investment actions.";
export const SAFETY_BUFFER_COVERED_LEGEND = "Covered Buffer";

/** Product section titles (approved product section names — reused live). */
export const DASH_ASSET_MIX_TITLE = "Asset Mix";
export const DASH_ASSET_MIX_CAPTION =
  "Breakdown of detected assets by category. Value-based allocation needs pricing data.";
export const PORT_BALANCE_TITLE = "Balance Overview";
/** Owner, 2026-12-28 ("yes"): was "Crypto " + "Assets Allocation"; the chart also shows stablecoins and PAXG. The onboarding tour and the Support FAQ name it too. */
export const PORT_ALLOCATION_TITLE = "Asset Allocation";
/** Donut empty-state descriptions (shown under the $0 ring when nothing is priced yet). */
export const PORT_BALANCE_EMPTY = "Your split between crypto and stablecoins will appear here.";
/** The same line for a user whose saved goal has RWA on, while the gold class is on. Ashot, 2026-12-29. */
export const PORT_BALANCE_EMPTY_RWA = "Your split between crypto, stablecoins and RWA will appear here.";
export const PORT_ALLOCATION_EMPTY = "Here you will see your portfolio breakdown.";
export const PORT_DEPLOYMENT_TITLE = "Asset Deployment Overview";
export const PORT_LIQUID_TITLE = "Liquid Assets";
/**
 * The green chip in a token's detail drawer saying WealthSmith counts it (Ashot, 2026-12-02; it was first a badge on the
 * table row with this on hover, then moved into the drawer). "Verified" = our approved tokens and Jupiter-verified
 * ones; never a token left out of the totals.
 */
export const VERIFIED_TOKEN_LABEL = "Verified token";
export const PORT_LIQUID_CAPTION =
  "Assets sitting in connected wallet, not earning passive income.";
export const PORT_STAKED_TITLE = "Staked Assets";
export const PORT_STAKED_CAPTION = "Earning yield via trusted staking protocols.";
export const PORT_YIELD_TITLE = "Yield Strategies";
export const PORT_YIELD_CAPTION =
  "Assets deployed in yield-generating strategies and vaults.";
export const DETECTED_ASSETS_TITLE = "Detected Wallet Assets";

/* Sourced pricing (tokenPrices.ts — DefiLlama primary, Jupiter fallback). USD
 * values come ONLY from these approved feeds, labeled with source + "as of" time;
 * unpriced positions stay "—". Never invented (rules/financial-logic-boundaries.md). */
export const PRICES_AS_OF_PREFIX = "Prices as of";
export const PRICES_SOURCE_NOTE = "Live prices via DefiLlama and Jupiter.";
export const ALLOCATION_BY_VALUE_CAPTION =
  "Allocation by USD value. Excludes positions without a sourced price.";
/**
 * On hover of a portfolio total that reads "\u2014" (Ashot, 2026-12-28, D9: "remove 'Excludes positions without a sourced price.' if
 * in total we show \u2014, show on hover why"; "wording ok"). After his approved "We couldn\u2019t price your PAXG, so your RWA
 * share isn\u2019t shown." Up to two tokens by name; the last one is for any other reason (a debt, an old value).
 */
export const totalNotPricedReason = (names: readonly string[]): string =>
  `We couldn\u2019t price ${names.length > 2 ? `${names.length} of your tokens` : `your ${names.join(" and ")}`}, so your total isn\u2019t shown.`;
export const TOTAL_NOT_VERIFIED_REASON = "Some portfolio values could not be verified, so your total isn\u2019t shown.";
export const VALUE_EXCLUDES_UNPRICED = "Excludes positions without a sourced price.";
/**
 * Tokens left out of the portfolio: not on our approved list and not verified by Jupiter (or
 * with no sourced price). They are listed without a value and never counted. Said once, in the
 * Liquid Assets card, with the number — so a total that is smaller than the wallet looks is
 * explained where the tokens are.
 */
export const leftOutTokensNote = (count: number): string =>
  count === 1
    ? "1 token we couldn\u2019t verify isn\u2019t included in your totals."
    : `${count} tokens we couldn\u2019t verify aren\u2019t included in your totals.`;
/**
 * APPROVED 2026-12-30 ("As you recommend" — UNPRICED_ASSET_RECORD). Staked-SOL tokens from Sanctum's list that have no
 * sourced price: listed with no value and left out of the totals, like the tokens above. Said in the Staked Assets card,
 * where those rows are. A wallet with both kinds reads both sentences, each as approved.
 */
export const unpricedTokensNote = (count: number): string =>
  count === 1
    ? "1 token without a price isn\u2019t included in your totals."
    : `${count} tokens without a price aren\u2019t included in your totals.`;
/** Under a left-out token's name in the list. */
/** Current vs Recommended Allocation — current is live; recommended is unavailable. */
export const ALLOCATION_CURRENT_CAPTION =
  "Your current mix by USD value. A recommended target mix needs your plan's allocation logic.";
export const ALLOCATION_LABEL_CRYPTO = "Crypto";
export const ALLOCATION_LABEL_STABLES = "Stables";
/**
 * OWNER WORDING 2026-12-23 (gold stage 1). The label of the gold slice / row. Ashot, 2026-12-23, on the three shares: "gold is rwa right?
 * we can say % crypto %stablecoins %rwa". Reachable only while GOLD_CLASS_ENABLED (wallet/goldClass.ts) is on — it is off, so no user
 * sees this word today. (2026-12-30: the switch is ON since that day: wallet/goldClass.ts, GOLD_TURN_ON_RECORD.)
 */
export const ALLOCATION_LABEL_GOLD = "RWA";
/**
 * OWNER WORDING 2026-12-23 (gold stage 1). Total Portfolio Value caption while gold is held. Ashot, 2026-12-23: "crypto + stablecoins + rwa".
 * Reachable only while GOLD_CLASS_ENABLED is on.
 */
export const FS_TOTAL_VALUE_CAPTION_WITH_RWA = "Crypto + Stablecoins + RWA";
/**
 * RWA TARGET, STAGE 4 — OWNER-APPROVED WORDING, 2026-12-23 (Ashot: "wording looks good"; wallet/goldClass.ts,
 * GOLD_RWA_ANSWERS_RECORD). Shown under the bars of "Current vs Recommended Allocation", and said in the card's spoken
 * summary, when a user WITH an RWA target holds PAXG that has no price (decision 7, "agree on both": the RWA row then
 * shows no percentage). "PAXG" is the per-asset name he asked to keep ("Yes keep PAXG where it says sol usdc etc").
 * Reachable only while GOLD_CLASS_ENABLED (wallet/goldClass.ts) is on AND the user switched gold on AND his share is
 * above 0 — it is off, so no user sees this today. (Until that approval this sentence was marked as proposed.)
 * (2026-12-30: the switch is ON since that day: wallet/goldClass.ts, GOLD_TURN_ON_RECORD.)
 */
export const ALLOCATION_RWA_UNPRICED = "We couldn\u2019t price your PAXG, so your RWA share isn\u2019t shown.";
/**
 * RWA TARGET, STAGE 4 (2026-12-23) — PROPOSED, NEEDS OWNER APPROVAL. What the Current RWA row shows in place of a
 * dollar amount while PAXG has no price: a dash, never a false "$0". The owner agreed that the row then shows no
 * percentage (decision 7, "agree on both"); the dash in place of the amount is not his words. Same reachability as the
 * sentence above. (Moved here from the component by the review of 2026-12-23.)
 */
export const ALLOCATION_RWA_NO_AMOUNT = "\u2014";
/**
 * PAXG with no price, in the hover box of the Recommended RWA bar, where the Current amount would stand (Ashot, 2026-12-25: "say that
 * price is unavailable or something like that").
 */
export const ALLOCATION_RWA_PRICE_UNAVAILABLE = "Price unavailable";
/**
 * In the hover box of both RWA bars while RWA is above its target and under the 10% sale line, where nothing is bought or sold
 * (Ashot, 2026-12-25, on case B8: "keep 10%, but explain it on hover"; the sentence he was shown, without its first
 * part: "from explanation, remove: 'RWA is above its target'").
 */
export const ALLOCATION_RWA_ABOVE_TARGET_NOTE = "We suggest selling only when it reaches 10% of your portfolio.";
/**
 * RWA TARGET, STAGE 4 — OWNER-APPROVED WORDING, 2026-12-23 (Ashot: "wording looks good"; wallet/goldClass.ts,
 * GOLD_RWA_ANSWERS_RECORD). One more row in the Rebalance review of a user WITH an RWA target whose priced PAXG has
 * reached his target share, beside "Current crypto allocation" and "Current stablecoin allocation": his RWA share of the
 * whole portfolio. It is a figure only — it names no sale (no gold sale is built). Same reachability as above. (Until
 * that approval this label was marked as proposed.)
 *
 * The fourth string he approved that day (the monthly plan's line under the bars) was removed at his word on 2026-12-25.
 */
export const REVIEW_LABEL_CURRENT_RWA_ALLOCATION = "Current RWA allocation";
/** Current vs Recommended Allocation — group labels + compare captions. */
export const ALLOCATION_GROUP_CURRENT = "Current";
export const ALLOCATION_GROUP_RECOMMENDED = "Recommended";
/** Allocation empty state (disconnected / no plan): shown under the disabled illustrative bars. */
export const ALLOCATION_EMPTY_PROMPT = "Add your goal and risk to view your ideal portfolio mix.";
export const ALLOCATION_COMPARE_CAPTION =
  "Your live mix vs your target allocation. Your target is based on your risk tolerance, timeline, financial goal, cash flow, and current market conditions — a modeled target, not advice.";
export const ALLOCATION_NO_RISK =
  "Set your risk level to see a recommended target mix.";
/* Step 22F (slice 5) — canonical target-state captions for the allocation summary. No market score/band/attribution. */
export const ALLOCATION_TARGET_CURRENT = "All target-allocation inputs are current.";
export const ALLOCATION_MARKET_EXCLUDED = "Market data was excluded from this calculation.";
export const ALLOCATION_TARGET_LOADING = "Your recommended target allocation is loading.";
export const ALLOCATION_TARGET_UNAVAILABLE = "Your recommended target allocation is currently unavailable.";
/* Step 22F (slice 6) — informational Market Conditions surface. Informational only; no buy/sell/emotional/timing language. */
export const MARKET_CONDITIONS_HEADING = "Market conditions";
export const MARKET_CONDITIONS_SCOPE = "Broad crypto-market sentiment";
export const MARKET_CONDITIONS_SOURCE = "Data source: CoinMarketCap";
export const MARKET_CONDITIONS_AS_OF_PREFIX = "As of";
export const MARKET_CONDITIONS_EXPLANATION =
  "This input represents 10% of your target-allocation calculation and does not directly create buy or sell recommendations.";
export const MARKET_CONDITIONS_LOADING = "Loading market conditions…";
export const MARKET_CONDITIONS_UNAVAILABLE_PRIMARY = "Data unavailable";
export const MARKET_CONDITIONS_UNAVAILABLE_SIMPLE = "Market data is currently unavailable.";
export const MARKET_CONDITIONS_EXCLUDED =
  "The market component was excluded, and the remaining profile factors were renormalized.";
export const MARKET_CONDITIONS_STALE = "Market data is outside its approved freshness window.";
/* Target-allocation methodology tooltip — ONE sentence for every case (connected, disconnected, and stale/excluded
 * market data). "the latest available market conditions" is honest across states: the engine uses the freshest market
 * reading that passes its freshness gate, and none when no fresh reading is available. Keeps the planning-only
 * disclaimer. (The per-state allocation CARD captions below — current / market-excluded / loading / unavailable —
 * remain state-aware; this replaces only the tooltip's prior state-aware copy.) */
export const ALLOCATION_METHODOLOGY =
  "Recommended allocation is based on your risk tolerance, timeline, financial goal, cash flow, and the latest available market conditions. For planning only, not financial advice.";
/* Current vs Recommended Allocation "how it works" info popover. */
export const ALLOCATION_INFO_ARIA =
  "How Current vs Recommended Allocation is calculated";
export const ALLOCATION_INFO_TEXT =
  "Your current allocation compared with your target allocation. Your target is based on your risk tolerance, timeline, financial goal, cash flow, and current market conditions — for planning only, not financial advice.";
/** Overweight / underweight labels vs the risk-based target (per bucket). */
export const ALLOCATION_DELTA_ON = "On target";
export const ALLOCATION_DELTA_OVER = "Overweight";
export const ALLOCATION_DELTA_UNDER = "Underweight";

/** Additional live-fact / category labels (counts + on-chain balances only). */
export const REAL_WALLET_FACT_STAKE = "Native stake";
export const REAL_WALLET_FACT_PROTOCOL_POSITIONS = "Protocol positions";
export const REAL_WALLET_FACT_STABLES = "Stablecoins";
export const REAL_WALLET_FACT_UNKNOWN = "Unknown tokens";
export const REAL_WALLET_FACT_WALLET_HELD = "Wallet-held assets";

/* ---------- Goal Settings (patterns/goal-settings.md, content) ---------- */

/** patterns/goal-settings.md — page title "Goal" (also global_nav goal item label). */
export const GOAL_PAGE_TITLE = "Goal";

/** patterns/goal-settings.md — Copy Rules / Page Sections (section headings). */
export const GOAL_SECTION_GOAL_RISK = "Goal & Risk Tolerance";
export const GOAL_SECTION_FINANCES = "Finances";
export const GOAL_SECTION_CONTRIBUTION = "Contribution and Timeline";

/** patterns/goal-settings.md — Edit Mode (visible toggle label). */
export const GOAL_EDIT_MODE_LABEL = "Edit Mode";
/** Shown on the disabled Edit Mode toggle during the onboarding tour (Demo Mode's
 *  Goal page is editable, so it is no longer mentioned). */
export const GOAL_EDIT_DISABLED_TOOLTIP =
  "Unable to edit your goal during the onboarding.";

/** patterns/goal-settings.md — Field Groups (field labels). */
export const GOAL_FIELD_FINANCIAL_GOAL = "Financial Goal";
export const GOAL_FIELD_RISK = "Risk Tolerance";
export const GOAL_FIELD_INCOME = "Income";
export const GOAL_FIELD_EXPENSES = "Expenses";
export const GOAL_FIELD_SAVING = "Monthly Contribution";
export const GOAL_FIELD_CONTRIBUTION = "Contribution Frequency";
export const GOAL_FIELD_TIMELINE = "Timeline";

/** patterns/goal-settings.md — Copy Rules ("Optional" marker + helper copy). */
export const GOAL_OPTIONAL = "Optional";
export const GOAL_HELPER_INCOME = "Estimate your average monthly income";
export const GOAL_HELPER_EXPENSES = "Estimate your average monthly expenses";
export const GOAL_HELPER_SAVING = "We’ll use this to model your contribution plan";

/** patterns/goal-settings.md — footer actions. */
export const GOAL_SAVE = "Save Changes";
/** Hover on Save Changes while nothing differs from the saved goal (Ashot, 2026-12-25: "tell on hover why save is disabled"). Wording approved by him the same day. */
export const GOAL_SAVE_NO_CHANGES = "There are no changes to save yet.";
export const GOAL_DISCARD = "Discard Changes";
/** Discard-confirmation dialog (unsaved Goal edits: Discard click or navigating away). */
export const GOAL_DISCARD_CONFIRM_TITLE = "Discard Changes?";
export const GOAL_DISCARD_CONFIRM_BODY =
  "You have unsaved changes. Are you sure you want to discard them?";
export const GOAL_DISCARD_CONFIRM_CANCEL = "Cancel";

/** patterns/goal-settings.md — Save Confirmation; also content/empty-error-loading-copy.md + content/ui-copy-rules.md. */
export const GOAL_SAVED_TOAST = "Goal settings saved";

/*
 * INVESTMENTS › METHOD ON THE GOAL PAGE (2026-12-25, components/GoalSettings.tsx). Ashot, in place of the "Include RWA" switch and its
 * description: "let's have a card with heading Investments, and then have a selector called 'Method' - inside we'll have ... Crypto &
 * RWA, Crypto Only. Later on we'll add more options there. and we don't need this description". Heading, label and options are his.
 * Shown only while GOLD_CLASS_ENABLED (wallet/goldClass.ts) is on; it is off. (2026-12-30: the switch is ON since that day: wallet/goldClass.ts, GOLD_TURN_ON_RECORD.)
 */
export const GOAL_SECTION_INVESTMENTS = "Investments";
export const GOAL_FIELD_METHOD = "Method";
export const GOAL_METHOD_CRYPTO_RWA = "Crypto & RWA";
export const GOAL_METHOD_CRYPTO_ONLY = "Crypto Only";
/** Why Crypto & RWA cannot be chosen ("tell why on hover"). The second is for a big purchase, whose share is none below 5 Years. Approved 2026-12-24. */
export const GOAL_RWA_NEEDS_LONGER_TIMELINE = "To include RWA, choose a timeline longer than 1 year.";
export const GOAL_RWA_BIG_PURCHASE_NEEDS_5_YEARS = "To include RWA when saving for a big purchase, choose a timeline of 5 years or more.";
/**
 * Why an option cannot be chosen while the method is Crypto & RWA: hover on the option in the Timeline and Financial Goal menus.
 * APPROVED 2026-12-25 (shown to him, "Yes"). The sentences approved on 2026-12-24 ended "turn off Include RWA first"; only that part changed, as the switch is gone.
 */
export const GOAL_RWA_LOCKS_SHORT_TIMELINE = "To choose 1 year or less, change Method to Crypto Only first.";
export const GOAL_RWA_LOCKS_TIMELINE_BIG_PURCHASE = "When saving for a big purchase, RWA needs 5 years or more. Change Method to Crypto Only first.";
export const GOAL_RWA_LOCKS_BIG_PURCHASE = "To save for a big purchase, choose a timeline of 5 years or more, or change Method to Crypto Only first.";

/** Approved prototype-boundary note (Decision C) — visible on the Goal page. */
export const GOAL_PROTOTYPE_NOTE =
  "Saving updates your plan settings here. In this prototype, your Dashboard, " +
  "suggestions, Safety Buffer, and projections are not recalculated.";

/** content/onboarding-copy.md — Field Validation Copy. */
export const GOAL_ERR_REQUIRED_AMOUNT = "Enter an amount to continue.";
export const GOAL_ERR_INVALID_AMOUNT = "Enter a valid amount.";
export const GOAL_ERR_POSITIVE_AMOUNT = "Enter a positive amount.";

/* ---------- Support page (patterns/support-center.md, content/support-faq-content.md) ---------- */

/** patterns/support-center.md — page title / nav label. */
export const SUPPORT_PAGE_TITLE = "Support";

/** patterns/support-center.md — Search Behavior (placeholder) + Accessibility (label). */
/** The search field's clear button (components/SearchField) — Vetting and Support. */
export const SEARCH_CLEAR_LABEL = "Clear search";
export const SUPPORT_SEARCH_PLACEHOLDER = "Search help articles or keywords";
export const SUPPORT_SEARCH_LABEL = "Search support articles";

/** patterns/support-center.md — Empty States (Search No Results). */
export const SUPPORT_NO_RESULT_TITLE = "No help articles found";
export const SUPPORT_NO_RESULT_DESC = "Try another keyword, ask Smith AI, or contact us.";

/** Support page — "still need help" contact CTA (below the FAQ). */
export const SUPPORT_HELP_CTA_TITLE = "Still need help?";
export const SUPPORT_HELP_CTA_DESC =
  "We’re happy to assist — get in touch and we’ll get back within 24 hours.";

/* Contact Us modal (patterns/support-center.md — Contact Us Modal + Decisions). */
/** patterns/support-center.md — Contact Us entry point / modal title. */
export const CONTACT_TITLE = "Contact Us";
/** patterns/support-center.md — Contact Us Modal fields + actions. */
export const CONTACT_FIELD_EMAIL = "Your Email";
export const CONTACT_FIELD_DESCRIPTION = "Description";
export const CONTACT_CANCEL = "Cancel";
export const CONTACT_SEND = "Send Message";
/** patterns/support-center.md — Contact Form recommended safety copy. */
export const CONTACT_SAFETY_NOTE = "Do not include seed phrases, private keys, or passwords.";
/** Approved prototype note (Decision A) — visible in the Contact Us modal. */
export const CONTACT_PROTOTYPE_NOTE = "This prototype does not send support messages.";
/** Approved prototype-safe success toast (Decision A — replaces "Message sent"). */
export const CONTACT_SUCCESS_TOAST = "Message sent";
/** patterns/support-center.md — Contact Form Validation copy. */
export const CONTACT_ERR_EMAIL_REQUIRED = "Enter your email so we can reply.";
export const CONTACT_ERR_EMAIL_INVALID = "Enter a valid email address.";
export const CONTACT_ERR_DESC_REQUIRED = "Describe what you need help with.";
/** patterns/support-center.md — Accessibility (modal close button accessible label). */
export const CONTACT_CLOSE_LABEL = "Close Contact Us dialog";

/* ---------- Onboarding (verbatim from content/onboarding-copy.md) ----------
 * Step 1 (disconnected onboarding shell): Welcome + Wallet/Demo entry copy.
 * Option labels for goal fields come from Goal Settings (goalState.ts) per the
 * approved Decision A — not repeated here. Later steps add their own copy. */
/** patterns/onboarding-with-smith-ai.md + dashboard-layout.md — panel heading. */
export const ONBOARDING_PANEL_LABEL = "Onboarding";
/** patterns/onboarding-with-smith-ai.md — Accessibility (progress bar label). */
export const ONBOARDING_PROGRESS_LABEL = "Onboarding progress";
/** onboarding-copy.md — Welcome Step (onboarding.welcome.title). Smith greets first. */
export const ONBOARDING_WELCOME_TITLE =
  "Hi, I’m Smith. I’ll help you set up your WealthSmith plan.";
/** onboarding-copy.md — Welcome Step (onboarding.welcome.description). */
export const ONBOARDING_WELCOME_DESC =
  "Connect your wallet to see wallet-backed portfolio context, or try Demo Mode with sample data.";
/** onboarding-copy.md — Welcome Step (onboarding.welcome.helper). */
export const ONBOARDING_WELCOME_HELPER = "You can update your plan later.";
/** onboarding-copy.md — Welcome Step (Smith AI companion message). */
export const ONBOARDING_WELCOME_COMPANION =
  "Whenever you’re ready, choose how you’d like to start.";
/** onboarding-copy.md — Connected Onboarding Welcome (Chat). Smith acknowledges
 *  the connection safely before the first question — no claim that wallet data
 *  was loaded/analyzed, no claim recommendations already exist. */
export const ONBOARDING_CONNECTED_TITLE = "Great — your wallet is connected.";
export const ONBOARDING_CONNECTED_DESC =
  "Now I’ll ask a few quick questions so WealthSmith can shape your plan around your goals.";
export const ONBOARDING_CONNECTED_COMPANION =
  "It only takes a moment, you stay in control, and nothing is bought, sold, or moved during setup.";
/** onboarding-copy.md — Wallet Entry Step (wallet helper). */
export const ONBOARDING_WALLET_HELPER =
  "WealthSmith reads balances and positions only. Your funds stay in your wallet.";
/** onboarding-copy.md — Wallet Entry Step (demo helper). */
export const ONBOARDING_DEMO_HELPER =
  "Demo Mode uses sample data and does not connect your wallet.";
/** onboarding-copy.md — Wallet Entry Step (security note). */
export const ONBOARDING_SECURITY_NOTE = "Never share your seed phrase or private key.";

/* Connected onboarding preview (wallet connected, goal incomplete) — verbatim
 * from content/onboarding-copy.md (Connected Onboarding Preview). Replaces the
 * disconnected "connect a wallet" copy on the left preview once a wallet is
 * connected; still shows no portfolio values / suggestions / Top Pick. */
export const ONBOARDING_PREVIEW_TITLE = "Finish setting up your plan";
export const ONBOARDING_PREVIEW_DESC =
  "Your wallet is connected. Complete your goal setup to view your WealthSmith dashboard.";
export const ONBOARDING_PREVIEW_METRIC = "Complete goal setup to see this metric.";

/* Conversational typing indicator — verbatim from content/onboarding-copy.md
 * (Typing Indicator Copy) + components/smith-ai-typing-indicator.md. */
export const ONBOARDING_TYPING = "Smith is writing…";
export const ONBOARDING_TYPING_LABEL = "Smith AI is writing.";
/* Chat controls — content/onboarding-copy.md (Chat Controls Copy + Global Labels). */
export const ONBOARDING_SEND = "Send";
export const ONBOARDING_UNDO = "Undo";
export const ONBOARDING_MORE = "More";
export const ONBOARDING_RESTART = "Restart Onboarding";

/* ---- Step 2: goal-setup steps (connected onboarding). Titles/helpers/
 * companion/validation are verbatim from content/onboarding-copy.md. Choice
 * OPTIONS come from Goal Settings (state/goalState.ts, Decision A); the field
 * caption labels below are onboarding presentation only. ---- */
/** onboarding-copy.md — Global Onboarding Labels. */
export const ONBOARDING_CONTINUE = "Continue";
export const ONBOARDING_BACK = "Back";
export const ONBOARDING_SKIP = "Skip for Now";

/** Financial Goal step. */
export const ONBOARDING_GOAL_TITLE = "What’s your main goal right now?";
export const ONBOARDING_GOAL_DESC =
  "Choose the answer that feels closest — you can update it later.";
export const ONBOARDING_GOAL_HELPER = "You can update this later.";
export const ONBOARDING_GOAL_COMPANION =
  "This helps WealthSmith frame your plan around what matters most to you.";
export const ONBOARDING_GOAL_LABEL = "Financial Goal";

/** Time Horizon step. */
export const ONBOARDING_HORIZON_TITLE = "How long do you want this plan to look ahead?";
export const ONBOARDING_HORIZON_DESC =
  "This helps WealthSmith frame your plan around your timeline.";
export const ONBOARDING_HORIZON_HELPER =
  "This helps WealthSmith frame your plan around your timeline.";
export const ONBOARDING_HORIZON_COMPANION =
  "Longer timelines and shorter ones can call for different tradeoffs.";
export const ONBOARDING_HORIZON_LABEL = "Time Horizon";

/** Risk Level step. */
export const ONBOARDING_RISK_TITLE = "How much risk are you comfortable with?";
export const ONBOARDING_RISK_DESC =
  "There’s no perfect answer — pick what feels right for you today.";
export const ONBOARDING_RISK_HELPER =
  "There’s no perfect answer. Pick what feels right for your comfort level today.";
export const ONBOARDING_RISK_COMPANION =
  "You can adjust this later if your comfort level changes.";
export const ONBOARDING_RISK_LABEL = "Risk Level";

/** Monthly Income step. */
export const ONBOARDING_INCOME_TITLE = "What’s your monthly income?";
export const ONBOARDING_INCOME_DESC =
  "A rough estimate is fine — this helps show how much room your plan has to work with.";
export const ONBOARDING_INCOME_HELPER =
  "Use your best estimate. You can update it later.";
export const ONBOARDING_INCOME_LABEL = "Monthly Income";
export const ONBOARDING_INCOME_PLACEHOLDER = "4,000";
export const ONBOARDING_INCOME_COMPANION = "You can update it later.";
export const ONBOARDING_INCOME_ERR_MISSING = "Enter your monthly income.";
export const ONBOARDING_INCOME_ERR_INVALID = "Enter a valid monthly income amount.";

/** Monthly Expenses step. */
export const ONBOARDING_EXPENSES_TITLE = "What do you usually spend each month?";
export const ONBOARDING_EXPENSES_DESC =
  "We use this to understand your Safety Buffer before exploring any new ideas.";
export const ONBOARDING_EXPENSES_HELPER =
  "Use an average monthly amount. You can update it later.";
export const ONBOARDING_EXPENSES_LABEL = "Monthly Expenses";
export const ONBOARDING_EXPENSES_PLACEHOLDER = "1,000";
export const ONBOARDING_EXPENSES_COMPANION = "An average month is perfect.";
export const ONBOARDING_EXPENSES_ERR_MISSING = "Enter your monthly expenses.";
export const ONBOARDING_EXPENSES_ERR_INVALID = "Enter a valid monthly expenses amount.";

/** Contribution Rhythm step. */
export const ONBOARDING_CONTRIB_TITLE = "How often do you expect to add money?";
export const ONBOARDING_CONTRIB_DESC =
  "This helps WealthSmith understand your investing rhythm.";
export const ONBOARDING_CONTRIB_HELPER =
  "This helps WealthSmith understand your investing rhythm.";
export const ONBOARDING_CONTRIB_COMPANION =
  "Choose the closest option — it doesn’t set up any automatic deposits.";
export const ONBOARDING_CONTRIB_LABEL = "Contribution Rhythm";

/** Monthly Contribution step (required). */
export const ONBOARDING_SAVING_TITLE = "What’s your monthly contribution?";
export const ONBOARDING_SAVING_DESC = "The amount you plan to invest each month.";
export const ONBOARDING_SAVING_HELPER = "You can update this later.";
export const ONBOARDING_SAVING_LABEL = "Monthly Contribution";
export const ONBOARDING_SAVING_OPTIONAL = "Optional";
export const ONBOARDING_SAVING_PLACEHOLDER = "1,000";
export const ONBOARDING_SAVING_COMPANION =
  "It just helps WealthSmith picture your contributions; nothing is moved or invested automatically.";
export const ONBOARDING_SAVING_ERR_MISSING = "Enter your monthly contribution.";
export const ONBOARDING_SAVING_ERR_INVALID = "Enter a valid monthly contribution amount.";

/** onboarding-copy.md — Field Validation Copy (Negative Amount). */
export const ONBOARDING_ERR_POSITIVE = "Enter a positive amount.";

/* ---- Step 3: Review + Finish. Verbatim from content/onboarding-copy.md
 * (Review Step + Finish / Transition Step). Row labels reuse the step caption
 * constants above (Decision A / user Step-3 field naming). ---- */
export const ONBOARDING_REVIEW_TITLE = "Here’s what I have so far.";
export const ONBOARDING_REVIEW_DESC =
  "Take a look at your answers before I open your dashboard.";
export const ONBOARDING_REVIEW_HELPER = "You can edit any of these later from Goal.";
export const ONBOARDING_REVIEW_COMPANION =
  "You can edit any of these later from Goal settings.";
export const ONBOARDING_FINISH = "Finish Setup";
/** onboarding-copy.md — Finish / Transition Step (Success title), used as the
 *  completion toast. No description. */
export const ONBOARDING_FINISH_TOAST = "Onboarding completed";


/* ---------- Portfolio: External Holdings (manually added BTC/ETH) ---------- */

/** Portfolio section heading (peer of "Asset Deployment Overview"). */
export const EXT_HOLDINGS_SECTION_TITLE = "External Holdings";
/** Card title. */
export const EXT_MANUAL_TITLE = "Manually Added Assets";
/** Card caption. */
export const EXT_MANUAL_CAPTION =
  "Bitcoin and Ethereum held outside your connected Solana wallet.";
/** Per-row action label. */
export const EXT_ADD_LABEL = "Add";

/* ---------- External Holdings: Add manual asset modal ---------- */

/** Modal headings, one per addable chain. */
export const EXT_ADD_BTC_TITLE = "Add Bitcoin";
export const EXT_ADD_ETH_TITLE = "Add Ethereum";
/** Same dialog, reopened on an already-added asset to update the amount. */
export const EXT_MANAGE_BTC_TITLE = "Manage Bitcoin";
export const EXT_MANAGE_ETH_TITLE = "Manage Ethereum";

/** Amount field labels. */
export const EXT_BTC_AMOUNT_LABEL = "Bitcoin amount";
export const EXT_ETH_AMOUNT_LABEL = "Ethereum amount";

/** Neutral numeric placeholder shared by both amount fields. */
export const EXT_AMOUNT_PLACEHOLDER = "0.00";

/** Modal action labels. */
export const EXT_CANCEL_LABEL = "Cancel";
export const EXT_CONFIRM_LABEL = "Confirm";
export const EXT_CLOSE_LABEL = "Close";

/** Precision error: each chain has its own decimal limit (BTC 8, ETH 18). */
export const extDecimalsError = (chainName: string, decimals: number) =>
  `${chainName} supports up to ${decimals} decimal places.`;
/** Row action once an amount has been added. */
export const EXT_MANAGE_LABEL = "Manage";
/** Confirmation toast after an amount is added, e.g. "BTC added". */
export const extAddedToast = (symbol: string) => `${symbol} added`;

/* ---------------------------------------------------------------------------
 * Swap confirmation (Phase 4) — the in-app confirm step for a swap Protocol
 * Logic marked `in_app_confirm`. Source: content/ui-copy-rules.md → Swap
 * Confirmation Copy. Everything outside this step is a handoff and uses the
 * external-link copy above.
 *
 * What is true here, and what every string below has to stay consistent with:
 * WealthSmith prepares an unsigned transaction and checks that it performs the
 * terms shown. The user approves it in their own wallet, once, for that
 * transaction only. WealthSmith holds nothing and approves nothing.
 * ------------------------------------------------------------------------- */

export const SWAP_CONFIRM_TITLE = "Review this swap";

/**
 * The confirm step rendered as a SUBPAGE of the review, with its own back control.
 *
 * Shorter than the inline title because it is a destination now, not a section: the reader
 * navigated here deliberately and the review's own reasoning is behind them, so the heading
 * names the step rather than instructing them to read it.
 */
export const SWAP_CONFIRM_SUBPAGE_TITLE = "Review Swap";
/** Accessible name for the back control. The visible chevron carries no text. */
export const SWAP_CONFIRM_BACK_LABEL = "Back to the suggestion";

/**
 * Term labels.
 *
 * An estimate is marked on the FIGURE, with a leading `~`, rather than only in the label. The
 * mark then travels with the number: someone scanning the values sees which are approximate
 * without reading the labels, and the guaranteed figure is the one with no tilde. The minimum
 * must never carry one — it is exact and enforced on-chain, and marking it approximate would
 * undo the only promise this sheet makes.
 */
export const SWAP_CONFIRM_SELL_LABEL = "You swap";
export const SWAP_CONFIRM_RECEIVE_LABEL = "You receive";
export const SWAP_CONFIRM_MINIMUM_LABEL = "Min received";
export const SWAP_CONFIRM_PRICE_IMPACT_LABEL = "Price impact";
export const SWAP_CONFIRM_NETWORK_FEE_LABEL = "Network fee";
export const SWAP_CONFIRM_ROUTE_LABEL = "Route";

/**
 * The minimum's explanation, shown in an InfoPopover rather than as body copy —
 * it is a definition, and definitions belong in a tooltip.
 *
 * Only usable because it is literally true: the minimum is the transaction's own
 * on-chain threshold, and the swap reverts below it. Never reuse this sentence
 * for a tolerance, a target, or a provider's promise.
 */
export const SWAP_CONFIRM_MINIMUM_INFO_LABEL = "What is the minimum received?";
export const SWAP_CONFIRM_MINIMUM_INFO =
  "The least you will receive. This is enforced by the network: if the swap would deliver less, it fails and your funds stay in your wallet.";

/** Verification states. A statement about this transaction, never reassurance in general. */
export const SWAP_CONFIRM_CHECKING = "Checking Transaction";
/*
 * There is deliberately NO "checked" line. `ready` is the resting state — terms on screen,
 * Approve available — and a verdict above an unpressed button read as the swap having already
 * completed, which only the real completion screen may say.
 */

/** Actions. "Approve" describes what the user does in their wallet — not what we do. */
export const SWAP_CONFIRM_APPROVE_LABEL = "Approve";

/**
 * Why Approve cannot be pressed in Demo Mode.
 *
 * The ONE place this sheet shows a button that does nothing. Everywhere else an unavailable
 * action is absent rather than greyed out, because a dead button explains nothing — but Demo
 * Mode exists precisely to show people what the product does before they commit a wallet, and
 * hiding the final step would hide the thing they came to understand. So the button stays,
 * visibly unavailable, and says why on hover and on focus.
 *
 * Phrased as a fact about the mode, not a refusal of the person, and it names the way out.
 */
export const SWAP_CONFIRM_DEMO_DISABLED =
  "Demo Mode uses a sample portfolio. Connect your wallet to make a real swap.";
export const SWAP_CONFIRM_CANCEL_LABEL = "Cancel";
/**
 * The label on a lone dismissal.
 *
 * "Cancel" is the right word beside a primary action, where it means "not that one". Standing
 * by itself, with nothing left to decide, it asks the reader to cancel something that already
 * ended — and on the declined state it would be asking them to cancel their own cancellation.
 * A button that only dismisses a screen says Close.
 */
export const SWAP_CONFIRM_CLOSE_LABEL = "Close";

/*
 * There is deliberately NO countdown string here any more.
 *
 * The quote renews itself, so a clock would be reporting our bookkeeping, and a timer on a
 * financial confirmation pressures people to approve before they have finished reading. The
 * plan still expires; the reader is simply not made to watch it.
 */
/**
 * Expiry has its own title. It is NOT an outage: the terms were fine and ran out of time, and
 * showing it under "Couldn't prepare this swap" told the reader the wrong thing about why.
 *
 * Named for what expired — the QUOTE — rather than for "terms", which is our word and not the
 * reader's. The description leads with the money ("No transaction was submitted") because that
 * is the first thing anyone wants to know when a confirm screen changes under them, and then
 * says what a new quote is for: the price and fees may have moved while they were reading, so
 * the next screen is worth looking at rather than clicking through.
 */
export const SWAP_CONFIRM_EXPIRED_TITLE = "Your Swap Quote Expired";
export const SWAP_CONFIRM_EXPIRED_DESC =
  "No transaction was submitted. Get a new quote to review the latest price and fees.";

/**
 * The same ending, delivered as a toast once the review has closed itself.
 *
 * Used only after the quote has quietly re-quoted its full allowance with the page in front
 * of someone and still had no decision. At that point keeping a dead-end card on screen
 * offering a fourth attempt is an obstacle, so the review closes — and this is what stops
 * that being silent.
 *
 * ONE LINE, no helper. A toast is a notification, not a screen: it says which thing just
 * happened and gets out of the way. The explanation belongs on the card, which is one click
 * away and states it in full. It carries the card's name for the ending, minus the "Your" —
 * see SWAP_CONFIRM_EXPIRED_TOAST.
 */
/**
 * Shorter than the card's heading, and deliberately so. The card addresses someone who is
 * mid-decision and names the thing as theirs; a toast is a notification sliding past the
 * corner of a screen they may already have moved on from, where "Your" is a syllable in the
 * way. Same ending, same words for it, one fewer.
 */
export const SWAP_CONFIRM_EXPIRED_TOAST = "Swap Quote Expired";
/** The single-line form, for an inline notice rather than a titled state. */
export const SWAP_CONFIRM_EXPIRED = "Your swap quote expired. No transaction was submitted.";
/**
 * The action on the expired state. It names the THING the press produces — a new quote — rather
 * than the mechanic ("Refresh"), which told the reader what the app does instead of what they
 * get. Matches the heading's noun, so the button is visibly the answer to the sentence above it.
 */
export const SWAP_CONFIRM_REFRESH_LABEL = "Get New Quote";
/**
 * Send it again, from the top.
 *
 * Offered only where a retry is genuinely the remedy — the wallet refused to broadcast and
 * nothing happened — and never where something DID happen that a second attempt could
 * duplicate. The press re-quotes rather than resending the old transaction: the terms that
 * failed to send are a minute older than the ones the user would be agreeing to now.
 */
export const SWAP_CONFIRM_RETRY_LABEL = "Try Again";

/**
 * Outcomes. Success may be shown only after on-chain confirmation, and states the
 * amount ACTUALLY received; when that cannot be read, the figure is omitted rather
 * than replaced with the earlier estimate.
 */
export const SWAP_CONFIRM_COMPLETE_TITLE = "Swap Complete";
export const swapConfirmReceived = (amount: string, symbol: string) => `You received ${amount} ${symbol}.`;

/**
 * The settled screen's own words.
 *
 * The label and the figure are SEPARATE because they are typeset differently — the figure is
 * the one thing on this screen anybody came back for, and it carries the weight. The label
 * stays in the past tense and stays plain: the swap happened, and this is the result of it.
 */
export const SWAP_CONFIRM_RECEIVED_LABEL = "You received";
/**
 * What was given up, stated under what was gained and deliberately quieter.
 *
 * It is context, not the headline. A reader checking "did the right thing happen" needs both
 * halves, but only one of them is the answer to "what do I have now".
 */
export const swapConfirmSwapped = (amount: string, symbol: string) => `Swapped: ${amount} ${symbol}`;
/**
 * When the chain read could not produce a figure.
 *
 * The swap still confirmed — that is not in doubt, and the sentence leads with it so a
 * reader meeting a screen without its number is not left wondering whether the missing
 * figure means a missing swap. What we cannot do is state an amount: the rule has always
 * been to omit it rather than reprint the quote's estimate as though it were the outcome.
 *
 * TAKES THE SYMBOL, because "the exact amount" is vaguer than it needs to be when we know
 * precisely which token we could not count. It then points at the one place that does have
 * the figure, which is also the button in the footer.
 */
export const swapConfirmReceivedUnknown = (symbol: string) =>
  `Your swap succeeded. We couldn\u2019t load the exact ${symbol} amount received. View the transaction on Solscan for details.`;
/** Dismisses a finished swap. Not "Close": nothing is being closed unfinished. */
export const SWAP_CONFIRM_DONE_LABEL = "Done";
export const SWAP_CONFIRM_VIEW_TRANSACTION = "View on Solscan";

/** Failure states. None blames the user; each says what is true about their funds. */
/**
 * A decline is the user's own decision, and the copy says so without making it sound like an
 * outcome that happened TO them. "Not approved" was a verdict in the passive voice — it named
 * the state of the request rather than what the person did. "Swap Canceled" names the thing
 * they cancelled, in their words.
 *
 * The description then says where the decision was made ("in your wallet"), because the wallet
 * and this screen are two different surfaces and a reader who pressed Reject in a popup should
 * see that reflected here, and accounts for the money twice over: nothing was submitted, and
 * nothing moved. Those are separate reassurances — a transaction can be submitted and fail —
 * and on the one ending the user chose, both are worth stating plainly.
 */
export const SWAP_CONFIRM_DECLINED_TITLE = "Swap Canceled";
/**
 * THE one sentence for a request declined in the wallet, on every flow (Ashot, 2026-12-12): swap, stake, the
 * lending venues, Meteora — and Burn, which says it of the tokens rather than the funds. Funds first: it is what
 * the reader wants to know.
 */
export const WALLET_DECLINED_DESC = "Your funds haven’t moved. The request was declined in your wallet, so no transaction was submitted.";
export const SWAP_CONFIRM_DECLINED_DESC = WALLET_DECLINED_DESC;

/** A PAXG swap whose cost went over its limit between the review and the swap (APPROVED 2026-12-29: "build it for both, wording ok"). */
export const SWAP_CONFIRM_GOLD_OVER_LIMIT_TITLE = "Swap Costs Too Much Right Now";
export const SWAP_CONFIRM_GOLD_PURCHASE_OVER_LIMIT_DESC = "Swapping USDC to PAXG would cost more than 0.5% right now. Your funds haven\u2019t moved.";

export const SWAP_CONFIRM_UNAVAILABLE_TITLE = "Couldn’t Prepare Your Swap";
export const SWAP_CONFIRM_UNAVAILABLE_DESC =
  "We couldn’t load a swap quote right now. No transaction was submitted, and your funds haven’t moved.";

/**
 * The refusal that justifies the whole step. Deliberately not softened.
 *
 * It names the check and says WE stopped — not that something failed, not that the provider
 * was at fault. The hand-off used to be a sentence here ("You can swap on Jupiter directly");
 * it is a button now, so the prose can stay on the one thing only we can explain: why a swap
 * the user asked for did not reach their wallet.
 */
export const SWAP_CONFIRM_VERIFICATION_FAILED_TITLE = "We Couldn’t Verify This Swap";
export const SWAP_CONFIRM_VERIFICATION_FAILED_DESC =
  "The transaction details didn’t match the swap quote, so we stopped before requesting your approval. No transaction was submitted.";

/**
 * The wallet could not send it. Nothing reached the network, so there is no signature, no
 * transaction to look up, and no fee.
 *
 * "Your swap", not "the swap": this is the one failure where nothing at all happened, and
 * naming it as theirs keeps it a thing they still have rather than an event that went wrong
 * somewhere out of reach. The description accounts for the money twice — nothing submitted,
 * nothing moved — and then says what to do, because unlike every other failure on this sheet
 * there is no obstacle in the way: the terms were fine and the send simply did not go. The
 * screen backs that sentence with an actual Try Again; see SWCS-5i.
 */
export const SWAP_CONFIRM_SUBMIT_FAILED_TITLE = "Your Swap Wasn’t Sent";
export const SWAP_CONFIRM_SUBMIT_FAILED_DESC =
  "No transaction was submitted. Your funds haven\u2019t moved. Please try again.";

/**
 * The chain RAN it and it reverted — a different outcome, and until now it borrowed the copy
 * above and said something untrue.
 *
 * A revert means the transaction was sent, did reach the network, and failed there. The tokens
 * were not swapped, but a network fee WAS charged, and the user holds a signature they can
 * look up. The screen even shows them the explorer link — so "the swap wasn't sent" sat
 * directly above a link to the transaction that was, demonstrably, sent.
 *
 * So: say it reached the network, say the tokens did not move, and say the fee was taken. The
 * fee is small and admitting it is the whole point — a person who checks Solscan will see it,
 * and finding it unmentioned is what turns a failed swap into a reason to distrust the app.
 */
export const SWAP_CONFIRM_REVERTED_TITLE = "Your Swap Failed";
/**
 * The first half: what happened to the tokens, and what it cost.
 *
 * The fee is stated as a charge that ALREADY HAPPENED, so it must be the fee the chain
 * actually took — read from the landed transaction, never the conservative estimate the
 * quote disclosed beforehand. Those are two different claims about two different moments,
 * and only one of them can follow the words "was charged".
 *
 * When the chain read produces no figure the sentence keeps the fact and drops the number.
 * Saying a fee was charged without naming it is incomplete; naming one we did not read
 * would be wrong, and a reader who checks Solscan sees the real one either way.
 */
export const swapConfirmRevertedDesc = (fee: { sol: string; usd: string | null } | null): string => {
  if (fee == null) return "Your tokens weren\u2019t swapped. A network fee was charged.";
  // `fee.usd` arrives with its own mark ("~$0.02", or "<$0.01" for the usual sub-cent fee).
  const amount = fee.usd ? `${fee.sol} SOL (${fee.usd})` : `${fee.sol} SOL`;
  return `Your tokens weren\u2019t swapped. A network fee of ${amount} was charged.`;
};
/**
 * The second half: what they can do, and what it may cost to do it.
 *
 * A retry here is not free, unlike the one on a swap that never left — and a screen that has
 * just told someone they paid for nothing may not then offer them a button without saying
 * the same thing could happen again. "May" because it depends on whether the next attempt
 * also reaches the chain; stating it as a certainty would be its own inaccuracy.
 */
// SWAP_CONFIRM_REVERTED_RETRY_NOTE removed 2026-12-15 (product owner: "when swap failed, let's remove this") — the
// failed screen keeps its title, what happened and the fee; Try Again stays.

/**
 * Submitted but unconfirmed. This must never read as failure: the transaction is
 * on-chain and may still succeed, and claiming otherwise would be a false claim
 * about the user's money.
 */
export const SWAP_CONFIRM_TIMEOUT_TITLE = "Awaiting Confirmation";
/**
 * WE stopped watching; the transaction did not stop. Every word here is built around that.
 *
 * "Taking longer than expected" names whose problem this is — ours, a deadline we set — and
 * keeps the swap's own status open. It may never say failed, lost or gone: the transaction is
 * on-chain and may well land a minute from now.
 *
 * The last sentence is the operative one. The real risk on this screen is not confusion, it
 * is a SECOND swap: someone who reads "we don't know" and starts again can end up executing
 * both. So the screen tells them to check first, and offers no button that would start one.
 */
export const SWAP_CONFIRM_TIMEOUT_DESC =
  "Confirmation is taking longer than expected. Your swap may still complete. Check its status before starting another swap.";
/**
 * SIGNED TOO LATE (Ashot's list, 2026-12-02): approved in the wallet after the transaction's life (about half a minute)
 * had run out. It never reached the network and never can — so, unlike the timeout above, we KNOW nothing moved, and
 * Try Again is safe. The same sentence as the staking and Kamino endings Ashot reviewed on 2026-12-01.
 */
export const SWAP_CONFIRM_NOT_LANDED_TITLE = "Your Swap Expired";
export const SWAP_CONFIRM_NOT_LANDED_DESC =
  "Your funds haven’t moved. The transaction wasn’t approved in time, so it expired before it reached the network. Try again, and approve it in your wallet right away.";

/**
 * In-flight states, after Approve and before an outcome.
 *
 * Added when the gallery showed that approving produced a blank sheet: the states existed in the
 * machine and nowhere on screen. Both are progress, not reassurance, and neither claims the swap
 * has happened — `confirmed` is the only state allowed to say that.
 */
/**
 * After Approve, the state lives in the BUTTON — a spinner and two words where the action was,
 * rather than a separate line under the terms. The eye is already on the button it just
 * pressed, and a sentence appearing elsewhere asks it to go looking.
 *
 * Short enough for a button, and still distinct from each other on purpose. A bare spinner
 * would be shorter still, but it cannot tell someone whose wallet is merely open from someone
 * whose transaction is already on the chain — and only the second means closing the tab will
 * not stop it. That distinction is worth two words.
 */
export const SWAP_CONFIRM_AWAITING_WALLET = "Waiting for Wallet";
export const SWAP_CONFIRM_SUBMITTING = "Confirming";

/**
 * The step INTO the confirm sheet, from the review's footer.
 *
 * Two steps exist because a plan lives 25 seconds: preparing one when the review opens would
 * start that clock while the person is still reading.
 *
 * REVIEWED AND CHANGED 2026-11-24, from "Continue to approve". The earlier note here argued
 * that "Swap" would claim the swap happens on this click. Overruled, for two reasons:
 *
 *   • It is the dominant convention. Phantom's equivalent button says "Swap Now" and also only
 *     opens a confirmation; nothing moves until a wallet signs. Writing our own step name
 *     instead of the word everyone else uses makes the reader translate.
 *   • Nothing can be lost to the misreading. The very next screen shows the terms and asks for
 *     Approve, so a person who thought the swap had already happened is corrected immediately
 *     and before any transaction exists.
 *
 * It also stays inside the rule that matters: we never describe WEALTHSMITH as acting. "Swap"
 * names what the USER is doing, exactly as "Approve" does.
 */
export const SWAP_CONFIRM_CONTINUE_LABEL = "Swap";
/**
 * The tooltip on a greyed Swap button when no connected wallet can sign for this session — the
 * wallet extension is not connected to the page, or it is on a different account from the one
 * signed in. Names the remedy, not the mechanism. Shown on hover and on focus, so a tap or a
 * Tab reaches it as well as a mouse.
 */
export const SWAP_ENTRY_WALLET_TOOLTIP = "Reconnect your wallet to swap";
/**
 * The review's primary action when the wallet link could not be reopened by pressing Swap — the
 * request was declined in the wallet, or the wallet is on a different account from the one
 * signed in. It takes Swap's place rather than sitting beside a greyed Swap: the one useful
 * thing to do next is the button. Pressing it tries again; once a wallet that can sign is
 * connected, Swap returns.
 */
export const SWAP_ENTRY_RECONNECT_LABEL = "Reconnect Wallet";
/**
 * The review's primary action when a swap could be made but no wallet is known to reconnect to
 * (the session's wallet is not installed in this browser). Opens the app's own Connect Wallet
 * dialog — the same label that dialog and the header use, because it is the same action.
 */
export const SWAP_ENTRY_CONNECT_LABEL = CONNECT_WALLET_LABEL;
/* ------------------------------------------------------------------ *
 * TRIM — several tokens, chosen and then swapped ONE AT A TIME.
 *
 * Decided 2026-11-26. A Trim can name several long-tail tokens, and each sale is its own
 * transaction. The review's button is "Trim"; it opens a selector; the chosen tokens are then
 * swapped to USDC one by one, each with its own terms and its own wallet approval, moving on
 * by itself after each success. Nothing here says WealthSmith sells anything: the user picks,
 * and the user approves every transaction.
 * ------------------------------------------------------------------ */
/** The Trim review's primary action — single-token and multi-token alike. */
export const TRIM_ACTION_LABEL = "Trim";
export const TRIM_SELECT_TITLE = "Select Tokens to Trim";
/** Under the title: what pressing the button will and will not do. */
export const TRIM_SELECT_INTRO =
  "Each token is swapped to USDC in its own transaction. You approve them one at a time.";
export const trimSelectCta = (count: number): string => (count === 1 ? "Trim 1 Token" : `Trim ${count} Tokens`);
/** What a token would bring, on its row. A preview: the terms approved are fetched at its turn. */
export const trimSelectPreview = (amount: string): string => `~${amount} USDC`;
/**
 * Why a token cannot be selected, on its own row. Short enough for one line beside the token,
 * and about THIS sale — "for this amount" where a smaller one might pass — never a verdict on
 * the token. Keyed by the quote layer's exclusion reason; anything unlisted gets the default.
 */
export const TRIM_BLOCKED_REASON: Record<string, string> = {
  price_impact_high: "Price impact is too high for this amount",
  estimated_cost_high: "Swap cost is too high for this amount",
  no_route: "No swap route available",
  not_transferable: "This token can\u2019t be transferred",
};
export const TRIM_BLOCKED_REASON_DEFAULT = "Can\u2019t be swapped right now";
/** The step's title while a token's terms are on screen: "Review Swap · 1 of 2". */
export const trimRunTitle = (index: number, total: number): string => `Review Swap \u00b7 ${index} of ${total}`;
/** Row statuses in the run and in the summary. */
export const TRIM_STATUS_WAITING = "Waiting";
export const TRIM_STATUS_ACTIVE = "In progress";
export const trimStatusReceived = (amount: string): string => `Received ${amount} USDC`;
/** Landed, but the delivered amount could not be read. Never an estimate in its place. */
export const TRIM_STATUS_SWAPPED = "Swapped";
export const TRIM_STATUS_NOT_STARTED = "Not started";
/**
 * The summary's title, by outcome. "Completed" only when every chosen token was swapped.
 */
export const TRIM_SUMMARY_ALL_TITLE = "Trim Complete";
export const TRIM_SUMMARY_SOME_TITLE = "Trim Partly Complete";
export const TRIM_SUMMARY_NONE_TITLE = "Nothing Was Trimmed";
export const trimSummaryReceived = (amount: string, swapped: number, total: number): string =>
  `You received ${amount} USDC from ${swapped} of ${total} ${total === 1 ? "token" : "tokens"}.`;
/** Landed swaps whose amounts could not all be read: say how many, promise no figure. */
export const trimSummarySwapped = (swapped: number, total: number): string =>
  `${swapped} of ${total} ${total === 1 ? "token was" : "tokens were"} swapped to USDC.`;
export const TRIM_SUMMARY_NONE_DESC = "No token was swapped, and your funds haven\u2019t moved.";
/**
 * When a swap was sent and we stopped watching it. It may still land, so the summary may not
 * say nothing moved, and it offers no retry for that token — a second swap beside it could
 * execute both.
 */
export const TRIM_SUMMARY_PENDING_NOTE =
  "A swap is still awaiting confirmation and may yet complete. Check its status before trying again.";
/** Read to assistive technology while the wallet is being reconnected; the button only spins. */
export const SWAP_ENTRY_RECONNECTING = "Reconnecting wallet";
/**
 * The review's primary action when no swap can be offered right now: re-run the route
 * comparison. It replaced a "Refresh comparison" text button at the bottom of the body, which
 * sat below the fold and named our mechanism instead of what the reader gets.
 */
export const SWAP_ENTRY_CHECK_AGAIN_LABEL = "Check Again";
/** Read to assistive technology while that re-run is in flight; the button itself only spins. */
export const SWAP_ENTRY_CHECKING_AGAIN = "Checking for updated quotes";

/* ------------------------------------------------------------------ *
 * Kamino deposit / withdraw — the in-app flow (2026-11-28).
 *
 * Same shape and voice as the swap confirm step: a review, an approval in the user's own wallet,
 * and an ending that always says what happened to the money. The verb is always "deposit" or
 * "withdraw" — never "invest", "earn now", "start earning" or "move funds".
 * ------------------------------------------------------------------ */

export type LendCopyKind = "deposit" | "withdraw";
/** Where the deposit or withdrawal goes. Absent everywhere = Kamino, so every Kamino line reads exactly as before. */
export type LendCopyVenue = "kamino" | "jupiter_lend" | "kamino_vault";

/** The card's button. Opens the review; it does not deposit. */
export const LEND_CARD_REVIEW_LABEL = "Review Deposit";
/** The review's primary button. Prepares the transaction and shows its exact terms. */
export const lendContinueLabel = (kind: LendCopyKind): string => (kind === "deposit" ? "Deposit" : "Withdraw");
export const lendSubpageTitle = (kind: LendCopyKind): string => (kind === "deposit" ? "Review Deposit" : "Review Withdrawal");
/**
 * Why Approve cannot be pressed on a Kamino deposit or withdrawal in Demo Mode (Ashot, 2026-12-06: "in demo mode we
 * should always have the same functionality — the only difference is that the final button is disabled with a
 * tooltip"). The swap's own line, with the action named.
 */
export const lendConfirmDemoDisabled = (kind: LendCopyKind): string =>
  `Demo Mode uses a sample portfolio. Connect your wallet to make a real ${kind === "deposit" ? "deposit" : "withdrawal"}.`;

export const lendAmountLabel = (kind: LendCopyKind): string => (kind === "deposit" ? "You deposit" : "You withdraw");
export const lendVenueLabel = (kind: LendCopyKind): string => (kind === "deposit" ? "Into" : "From");
export const LEND_VENUE_VALUE = "Kamino USDC lending";
/**
 * JUPITER LEND (2026-12-09) — in-app Deposit / Withdraw on a position the wallet already holds. Written to mirror
 * the Kamino lines; reviewed by Ashot 2026-12-10 ("wordings are good"). Jupiter Lend is never suggested, so there is no card copy.
 */
export const JUPITER_LEND_VENUE_VALUE = "Jupiter Lend USDC";
/**
 * KAMINO VAULTS (2026-12-10) — in-app Deposit / Withdraw on any Kamino USDC vault the wallet already holds. Each vault
 * is named by its own on-chain name ("Steakhouse USDC", "Allez USDC"…); with no name, "Kamino vault". Written to
 * mirror the Jupiter Lend lines; reviewed by Ashot 2026-12-10 ("wordings are good"). No vault is ever suggested, so there is no card copy.
 */
const vaultLabel = (vaultName?: string | null): string => (vaultName && vaultName.trim() ? `the ${vaultName.trim()} vault` : "the Kamino vault");
/** How a sentence names the place the USDC is in: "In Kamino", "In Jupiter Lend", "In the Allez USDC vault". */
const lendVenuePlace = (venue: LendCopyVenue, vaultName?: string | null): string =>
  venue === "jupiter_lend" ? "Jupiter Lend" : venue === "kamino_vault" ? vaultLabel(vaultName) : "Kamino";
/** "Allez USDC (Kamino vault)"; "Kamino vault" when the vault has no name. */
export const kaminoVaultVenueValue = (vaultName?: string | null): string =>
  vaultName && vaultName.trim() ? `${vaultName.trim()} (Kamino vault)` : "Kamino vault";
export const lendVenueValue = (venue: LendCopyVenue = "kamino", vaultName?: string | null): string =>
  venue === "jupiter_lend" ? JUPITER_LEND_VENUE_VALUE : venue === "kamino_vault" ? kaminoVaultVenueValue(vaultName) : LEND_VENUE_VALUE;
export const kaminoVaultRowDepositTitle = (vaultName?: string | null): string => `Deposit USDC into ${vaultLabel(vaultName)}`;
export const kaminoVaultRowDepositDescription = (vaultName?: string | null): string => `Add USDC to your position in ${vaultLabel(vaultName)} on Kamino.`;
export const kaminoVaultWithdrawTitle = (vaultName?: string | null): string => `Withdraw USDC from ${vaultLabel(vaultName)}`;
export const kaminoVaultWithdrawDescription = (vaultName?: string | null): string => `Withdraw USDC from your position in ${vaultLabel(vaultName)} back to your wallet.`;
/** The Kamino line, for a vault: a valued position counts toward the buffer for as much as can be withdrawn now. */
export const kaminoVaultFromBufferTooltip = (vaultName?: string | null): string =>
  `This part still counts toward your Safety Buffer while it can be withdrawn from ${vaultLabel(vaultName)}.`;
export const JUPITER_LEND_ROW_DEPOSIT_TITLE = "Deposit USDC into Jupiter Lend";
export const JUPITER_LEND_ROW_DEPOSIT_DESCRIPTION = "Add USDC to your Jupiter Lend position.";
export const JUPITER_LEND_WITHDRAW_TITLE = "Withdraw USDC from Jupiter Lend";
export const JUPITER_LEND_WITHDRAW_DESCRIPTION = "Withdraw USDC from your Jupiter Lend position back to your wallet.";
/** The Kamino line, for Jupiter Lend: a valued position counts toward the buffer for as much as can be withdrawn now. */
export const JUPITER_LEND_FROM_BUFFER_TOOLTIP = "This part still counts toward your Safety Buffer while it can be withdrawn from Jupiter Lend.";
export const LEND_APY_LABEL = "Variable APY";
/**
 * Deposit review, only when part of the deposit is Safety Buffer money (product decision 2026-12-01).
 * Reviewed by Ashot 2026-12-01.
 */
export const LEND_FROM_BUFFER_LABEL = "From your Safety Buffer";
/**
 * NO TRUSTED KAMINO RATE (Ashot, 2026-12-01: "Do the same for Kamino" as for staking). The card stays and says the
 * rate is not available — no stale, published-only or written-in figure — and its review hands off to Kamino's own
 * app. There is no in-app deposit without a rate. Reviewed by Ashot 2026-12-11: the first sentence only ("remove this:
 * Your deposit stays in USDC. The live lending rate isn’t available right now. You can still deposit it on Kamino.");
 * the missing rate is said by the APY box's "Not available" and its tooltip.
 */
export const LEND_NO_RATE_DESCRIPTION =
  "Deposit USDC into Kamino’s SOL/BTC lending market.";
export const LEND_RATE_UNAVAILABLE_VALUE = "Not available";
export const LEND_RATE_UNAVAILABLE_TOOLTIP = "The live lending rate isn’t available right now, so no estimate is shown.";
/** "Deposit on Kamino" — the review's hand-off button, with the open-in-new icon. */
export const lendExternalCtaLabel = (protocol: string): string => `Deposit on ${protocol}`;
/** The card's amount line when there is no rate to estimate with: "$2,600.00 eligible USDC". */
export const lendNoRateAmountText = (usd: string): string => `${usd} eligible USDC`;
export const LEND_FROM_BUFFER_TOOLTIP = "This part still counts toward your Safety Buffer while it can be withdrawn from Kamino.";
export const lendFromBufferTooltip = (venue: LendCopyVenue = "kamino", vaultName?: string | null): string =>
  venue === "jupiter_lend" ? JUPITER_LEND_FROM_BUFFER_TOOLTIP : venue === "kamino_vault" ? kaminoVaultFromBufferTooltip(vaultName) : LEND_FROM_BUFFER_TOOLTIP;
export const LEND_STAYS_IN_WALLET_LABEL = "Stays in your wallet";
export const LEND_NETWORK_FEE_LABEL = "Network fee";
/** First deposit only. Approved by Ashot 2026-11-28. */
export const LEND_SETUP_LABEL = "One-time Kamino account setup";
export const LEND_SETUP_INFO_LABEL = "What is the one-time setup?";
/** Ashot's wording, 2026-11-30. */
export const LEND_SETUP_INFO = "This SOL funds the creation of your Kamino lending account. It isn’t a WealthSmith fee.";
/** A withdrawal of everything closes the wallet's Kamino account; its rent comes back. */
export const LEND_RENT_RETURNED_LABEL = "Kamino account rent returned";
/** The vault: taking everything closes the wallet's emptied vault-share token account — a token account, not a Kamino account. */
export const KAMINO_VAULT_RENT_RETURNED_LABEL = "Account rent returned";
export const lendRentReturnedLabel = (venue: LendCopyVenue = "kamino"): string => (venue === "kamino_vault" ? KAMINO_VAULT_RENT_RETURNED_LABEL : LEND_RENT_RETURNED_LABEL);
/**
 * DEPOSIT / WITHDRAW FROM THE PORTFOLIO ROW, with an amount the user types (Ashot, 2026-12-04, after a Mobbin
 * review: Kraken, Uniswap, Glow, Base). One USDC field with Max inside it, the dollar value under it, the
 * balance beside it; until the amount is usable the button stays Deposit / Withdraw, disabled, and the line under
 * the field says why (Ashot, 2026-12-04).
 */
export const LEND_ROW_DEPOSIT_TITLE = "Deposit USDC into Kamino";
/** The card's description without "Your deposit stays in USDC." (Ashot, 2026-12-04). */
export const LEND_ROW_DEPOSIT_DESCRIPTION = "Deposit USDC into Kamino’s SOL/BTC lending market.";
export const LEND_AMOUNT_FIELD_LABEL = "Amount";
export const LEND_MAX_LABEL = "Max";
export const lendMaxAccessibleName = (kind: LendCopyKind): string => (kind === "deposit" ? "Use all the USDC in your wallet" : "Withdraw everything");
/** Beside the field: where the amount comes from. */
// A withdrawal: "Available: 1.99 USDC", for every venue (Ashot, 2026-12-10 — replaces "In Kamino: …"); the place is
// already named in the title. `venue` and `vaultName` are kept so every caller reads the same; a deposit is unchanged.
export const lendAvailableText = (kind: LendCopyKind, tokens: string, _venue: LendCopyVenue = "kamino", _vaultName?: string | null): string =>
  kind === "deposit" ? `In wallet: ${tokens} USDC` : `Available: ${tokens} USDC`;
/** Under the field, when the amount cannot be used. The button stays Deposit / Withdraw, disabled (Ashot, 2026-12-04). */
export const LEND_INVALID_AMOUNT_TEXT = "Enter a number, like 250 or 250.50.";
export const LEND_BELOW_MIN_TEXT = "The minimum is 1 USDC.";
export const lendTooMuchText = (kind: LendCopyKind, tokens: string, venue: LendCopyVenue = "kamino", vaultName?: string | null): string =>
  kind === "deposit" ? `You have ${tokens} USDC in your wallet.` : `You have ${tokens} USDC in ${lendVenuePlace(venue, vaultName)}.`;
export const LEND_EST_EARNINGS_LABEL = "Est. earnings";
export const lendEstEarningsValue = (usd: string): string => `+${usd}/yr`;
/** Withdraw everything (Ashot: "Yes, one line"). The exact rent is on the confirm step, from the simulation. */
export const LEND_CLOSES_ACCOUNT_NOTE = "Closes your Kamino account · ~0.024 SOL back";
/** A token account opened by the transaction (rare: a withdrawal into a wallet with no USDC account). */
export const LEND_ACCOUNT_RENT_LABEL = "Account rent";

export const LEND_PREPARING = "Preparing Transaction";
export const LEND_AWAITING_WALLET = "Waiting for Wallet";
/** The row's Deposit / Withdraw button while the transaction is prepared and checked (Ashot, 2026-12-04). */
export const lendPreparingLabel = (kind: LendCopyKind): string => (kind === "deposit" ? "Preparing Deposit" : "Preparing Withdrawal");
export const LEND_CONFIRMING = "Confirming";
export const LEND_APPROVE_LABEL = "Approve";
export const LEND_CANCEL_LABEL = "Cancel";
export const LEND_CLOSE_LABEL = "Close";
export const LEND_DONE_LABEL = "Done";
export const LEND_RETRY_LABEL = "Try Again";
/** The primary button of a step that timed out: it fetches fresh details, it does not repeat anything. */
export const LEND_REFRESH_LABEL = "Refresh";
export const LEND_VIEW_TRANSACTION = "View on Solscan";

export const lendCompleteTitle = (kind: LendCopyKind): string => (kind === "deposit" ? "Deposit Complete" : "Withdrawal Complete");
export const lendCompleteLabel = (kind: LendCopyKind): string => (kind === "deposit" ? "You deposited" : "You withdrew");
export const lendCompleteNote = (kind: LendCopyKind, venue: LendCopyVenue = "kamino", vaultName?: string | null): string =>
  kind !== "deposit" ? "The USDC is back in your wallet."
    : venue === "jupiter_lend" ? "Your USDC was deposited into Jupiter Lend."
    : venue === "kamino_vault" ? `Your USDC was deposited into ${vaultLabel(vaultName)}.`
    : "Your USDC was deposited into Kamino’s SOL/BTC lending market.";

const NOTHING_SENT = "No transaction was submitted, and your funds haven’t moved.";
const noun = (kind: LendCopyKind): string => (kind === "deposit" ? "Deposit" : "Withdrawal");
const lower = (kind: LendCopyKind): string => (kind === "deposit" ? "deposit" : "withdrawal");

export type LendFailureCopyKey =
  | "unavailable" | "insufficient_balance" | "insufficient_sol" | "no_position" | "verification_failed"
  | "expired" | "declined" | "submit_failed" | "reverted" | "confirm_timeout" | "not_landed";

/**
 * Title + body for every way a deposit or withdrawal can end without completing.
 * `figures` — for the two shortfalls: the wallet's balance, already formatted with its unit ("1.2 USDC",
 * "0.0123 SOL"), and for "Not Enough USDC" the amount asked for as well. Without them, the sentence
 * says the same without the balance. A figure is never guessed.
 */
export function lendFailureCopy(kind: LendCopyKind, failure: LendFailureCopyKey, figures?: { amountText?: string | null; availableText?: string | null }): { title: string; desc: string } {
  switch (failure) {
    case "unavailable":
      return { title: `Couldn’t Prepare Your ${noun(kind)}`, desc: "Your funds haven’t moved. No transaction was submitted. Please try again." };
    case "insufficient_balance":
      return {
        title: "Not Enough USDC",
        desc: figures?.amountText && figures.availableText
          ? `You’re trying to deposit ${figures.amountText}, but only ${figures.availableText} is available in your wallet. Add USDC to continue.`
          : "You’re trying to deposit more USDC than is available in your wallet. Add USDC to continue.",
      };
    case "insufficient_sol":
      return {
        title: "Not Enough SOL for Setup",
        desc: figures?.availableText
          ? `You need about 0.03 SOL to set up your Kamino account, but only ${figures.availableText} is available in your wallet. Add SOL to continue.`
          : "You need about 0.03 SOL to set up your Kamino account. Add SOL to continue.",
      };
    case "no_position":
      return { title: "Nothing to Withdraw", desc: `We couldn’t find a Kamino USDC deposit for this wallet. ${NOTHING_SENT}` };
    case "verification_failed":
      return {
        title: `${noun(kind)} Stopped`,
        desc: `We couldn’t verify that the prepared transaction matched your ${lower(kind)} details, so we stopped before requesting wallet approval. Your funds haven’t moved.`,
      };
    case "expired":
      return { title: `Your ${noun(kind)} Timed Out`, desc: `Your funds haven’t moved. The transaction expired before it was submitted. Refresh your ${lower(kind)} details to try again.` };
    case "declined":
      return { title: `${noun(kind)} Canceled`, desc: WALLET_DECLINED_DESC };
    case "submit_failed":
      return { title: `Your ${noun(kind)} Wasn’t Sent`, desc: "No transaction was submitted. Your funds haven’t moved. Please try again." };
    case "reverted":
      return {
        title: `Your ${noun(kind)} Failed`,
        desc: kind === "deposit"
          ? "Your USDC wasn’t deposited and is still in your wallet. A network fee was charged."
          : "Your USDC wasn’t withdrawn and is still in Kamino. A network fee was charged.",
      };
    case "confirm_timeout":
      return {
        title: "Awaiting Confirmation",
        desc: `Confirmation is taking longer than expected. Your ${lower(kind)} may still complete. Check its status before starting another ${lower(kind)}.`,
      };
    // Signed too late — it expired without reaching the network. The same sentence as staking's.
    // Reviewed by Ashot 2026-12-01.
    case "not_landed":
      return {
        title: `Your ${noun(kind)} Expired`,
        desc: "Your funds haven’t moved. The transaction wasn’t approved in time, so it expired before it reached the network. Try again, and approve it in your wallet right away.",
      };
  }
}

/* Withdraw: the amount is the suggestion's — the user is never asked to type one. */
/**
 * The amount of a withdrawal of the WHOLE position, before the exact figure is known: the position's value as
 * last read, stated plainly (Ashot, 2026-11-30 — it used to read "All (about … USDC)"). The confirm step
 * replaces it with the exact figure the simulation saw arrive as soon as the transaction is prepared.
 */
export const lendWithdrawAllText = (tokens: string): string => `${tokens} USDC`;

/* ------------------------------------------------------------------ *
 * Native SOL staking — stake / unstake / withdraw, in-app (2026-11-30).
 *
 * The same shape and voice as the Kamino flow, and it reuses that flow's generic labels (Approve,
 * Cancel, Close, Done, Try Again, Refresh, Preparing Transaction, Waiting for Wallet, Confirming,
 * Network fee, View on Solscan). The verbs are always "stake", "unstake" and "withdraw".
 *
 * Unstaking is two steps on Solana and the copy never hides that: Unstake starts a cooldown that ends
 * with the current epoch; Withdraw then returns the SOL to the wallet.
 * ------------------------------------------------------------------ */

export type StakeCopyKind = "stake" | "unstake" | "withdraw";

const stakeNoun = (kind: StakeCopyKind): string => (kind === "stake" ? "Stake" : kind === "unstake" ? "Unstake" : "Withdrawal");
const stakeLower = (kind: StakeCopyKind): string => stakeNoun(kind).toLowerCase();

/**
 * The review's primary button. Prepares the transaction and shows its exact terms. Plain "Stake":
 * naming the amount on it ("Stake 59.9 SOL") was tried and dropped the same day (Ashot, 2026-12-01).
 */
export const stakeContinueLabel = (kind: StakeCopyKind): string => (kind === "stake" ? "Stake" : kind === "unstake" ? "Unstake" : "Withdraw");
/** Under the validator's name on the staking review: what the validator keeps. "Fee on staking rewards", not "commission" (Ashot, 2026-12-01). */
export const stakeValidatorFeeText = (pctText: string): string => `${pctText}% fee on staking rewards`;
export const stakeSubpageTitle = (kind: StakeCopyKind): string => `Review ${stakeNoun(kind)}`;
export const stakeAmountLabel = (kind: StakeCopyKind): string => (kind === "stake" ? "You stake" : kind === "unstake" ? "You unstake" : "You withdraw");
export const stakeVenueLabel = (kind: StakeCopyKind): string => (kind === "stake" ? "With" : kind === "unstake" ? "From" : "To");
/** `validator` is the plan's own name for the one approved validator ("Jupiter"). Shown as the name alone — "Jupiter", not "Jupiter validator" (Ashot, 2026-12-01). */
export const stakeVenueValue = (kind: StakeCopyKind, validator: string): string => (kind === "withdraw" ? "Your wallet" : validator);
export const STAKE_APY_LABEL = "Estimated APY";
/** When a new stake begins earning: at the end of the current epoch. */
export const STAKE_STARTS_EARNING_LABEL = "Starts earning";
/** When an unstake finishes cooling down: at the end of the current epoch. */
export const STAKE_READY_TO_WITHDRAW_LABEL = "Ready to withdraw";
/** `about` is "about 13 hours" / "less than an hour", measured. Without a measurement the line names the event and no duration. */
export const stakeEpochValue = (about: string | null): string => (about ? `In ${about}` : "When the current epoch ends");
export const STAKE_ACCOUNTS_LABEL = "Stake accounts";
/** The stake account's rent-exempt reserve: locked on top of the stake, returned on withdrawal. */
export const STAKE_RENT_LABEL = "Stake account rent";
export const STAKE_RENT_INFO_LABEL = "What is stake account rent?";
/** "It isn’t a WealthSmith fee." was removed at Ashot's request, 2026-12-01. */
export const STAKE_RENT_INFO = "This SOL keeps your stake account open on Solana. It’s returned when you withdraw your stake.";

/** An unstake is not finished when its transaction lands — the SOL is still cooling down — so it is "Started", never "Complete". */
/** A landed stake reads "Staking Confirmed" — not "Stake Complete" (Ashot, 2026-12-01). */
export const stakeCompleteTitle = (kind: StakeCopyKind): string => (kind === "stake" ? "Staking Confirmed" : kind === "unstake" ? "Unstaking Started" : "Withdrawal Complete");
export const stakeCompleteLabel = (kind: StakeCopyKind): string => (kind === "stake" ? "You staked" : kind === "unstake" ? "You’re unstaking" : "You withdrew");
export function stakeCompleteNote(kind: StakeCopyKind, validator: string, about: string | null): string {
  if (kind === "stake") return `Your SOL is staked with ${validator}. It starts earning ${about ? `in ${about}` : "when the current epoch ends"}.`;
  if (kind === "unstake") return `Your SOL will be ready to withdraw ${about ? `in ${about}` : "when the current epoch ends"}.`;
  return "The SOL is back in your wallet.";
}

export type StakeFailureCopyKey =
  | "unavailable" | "insufficient_sol" | "below_minimum" | "already_unstaking" | "cooling_down" | "locked" | "not_your_stake_account"
  | "verification_failed" | "expired" | "declined" | "submit_failed" | "reverted" | "confirm_timeout" | "not_landed";

/**
 * Title + body for every way a stake, unstake or withdrawal can end without completing.
 * `figures` — for "Not Enough SOL": the amount asked for and the wallet's balance, each already
 * formatted with its unit ("1.5 SOL", "0.3634 SOL"). A figure is never guessed.
 */
export function stakeFailureCopy(kind: StakeCopyKind, failure: StakeFailureCopyKey, figures?: { amountText?: string | null; availableText?: string | null }): { title: string; desc: string } {
  switch (failure) {
    case "unavailable":
      return { title: `Couldn’t Prepare Your ${stakeNoun(kind)}`, desc: "Your funds haven’t moved. No transaction was submitted. Please try again." };
    case "insufficient_sol":
      if (kind === "stake") {
        return {
          title: "Not Enough SOL",
          desc: figures?.amountText && figures.availableText
            ? `You’re trying to stake ${figures.amountText}, but only ${figures.availableText} is available in your wallet. Add SOL to continue.`
            : "You’re trying to stake more SOL than is available in your wallet. Add SOL to continue.",
        };
      }
      return {
        title: "Not Enough SOL",
        desc: figures?.availableText
          ? `You need a small amount of SOL for the network fee, but only ${figures.availableText} is available in your wallet. Add SOL to continue.`
          : "You need a small amount of SOL for the network fee. Add SOL to continue.",
      };
    case "below_minimum":
      return { title: "Below the Minimum Stake", desc: "Solana requires at least 1 SOL per stake. Your funds haven’t moved." };
    case "already_unstaking":
      return { title: "Already Unstaking", desc: "This stake is already unstaking. Your funds haven’t moved." };
    case "cooling_down":
      return { title: "Not Ready to Withdraw Yet", desc: "This stake is still cooling down. It can be withdrawn once the current epoch ends. Your funds haven’t moved." };
    case "locked":
      return { title: "Stake Is Locked", desc: "This stake has a lockup that hasn’t ended, so it can’t be changed here. Your funds haven’t moved." };
    case "not_your_stake_account":
      return { title: "Couldn’t Find This Stake", desc: "We couldn’t find this stake for your wallet. It may have changed since this page loaded. Your funds haven’t moved." };
    case "verification_failed":
      return {
        title: `${stakeNoun(kind)} Stopped`,
        desc: `We couldn’t verify that the prepared transaction matched your ${stakeLower(kind)} details, so we stopped before requesting wallet approval. Your funds haven’t moved.`,
      };
    case "expired":
      return { title: `Your ${stakeNoun(kind)} Timed Out`, desc: `Your funds haven’t moved. The transaction expired before it was submitted. Refresh your ${stakeLower(kind)} details to try again.` };
    case "declined":
      return { title: `${stakeNoun(kind)} Canceled`, desc: WALLET_DECLINED_DESC };
    case "submit_failed":
      return { title: `Your ${stakeNoun(kind)} Wasn’t Sent`, desc: "No transaction was submitted. Your funds haven’t moved. Please try again." };
    case "reverted":
      return {
        title: `Your ${stakeNoun(kind)} Failed`,
        desc: kind === "stake" ? "Your SOL wasn’t staked and is still in your wallet. A network fee was charged."
          : kind === "unstake" ? "Your SOL is still staked. A network fee was charged."
          : "Your SOL wasn’t withdrawn and is still in its stake account. A network fee was charged.",
      };
    case "confirm_timeout":
      return {
        title: "Awaiting Confirmation",
        desc: `Confirmation is taking longer than expected. Your ${stakeLower(kind)} may still complete. Check its status before starting another ${stakeLower(kind)}.`,
      };
    // Signed too late — it expired without reaching the network. Reviewed by Ashot 2026-12-01.
    case "not_landed":
      return {
        title: `Your ${stakeNoun(kind)} Expired`,
        desc: "Your funds haven’t moved. The transaction wasn’t approved in time, so it expired before it reached the network. Try again, and approve it in your wallet right away.",
      };
  }
}

/* The consolidated DCA review behind "Review" (2026-12-07): one row and one action per asset. Drafted wording. */
export const DCA_REVIEW_PARTS_LABEL = "Contribution by asset";
export const DCA_REVIEW_PROGRESS_LABEL = "Contribution progress";
/** A part that is done, in the review (Ashot, 2026-12-07 — was "Done"). */
export const DCA_REVIEW_LEG_DONE = "Allocated";
export const DCA_REVIEW_CLOSE_LABEL = "Close";
export const DCA_REVIEW_DONE_LABEL = "Done";

/*
 * RWA TARGET, STAGE 5 (2026-12-24) — THE PAXG PART OF THE PLAN. APPROVED 2026-12-24 ("wording ok"), except the lines still marked PROPOSED: the strings in this block
 * (the asset is "PAXG" and the class "RWA" by his own words: "Yes keep PAXG where it says sol usdc etc", "RWA is good").
 * Reachable only while GOLD_CLASS_ENABLED (wallet/goldClass.ts) is on AND the user switched gold on AND his share is
 * above 0 — it is off, so no user sees any of this today. {amount} is a dollar figure.
 * (2026-12-30: the switch is ON since that day: wallet/goldClass.ts, GOLD_TURN_ON_RECORD.)
 */
/** APPROVED 2026-12-24 ("wording ok"). The PAXG row's button, like "Swap USDC for SOL". */
export const DCA_GOLD_SWAP_LABEL = "Swap USDC for PAXG";
/** APPROVED 2026-12-24 ("wording ok"). The PAXG part cannot be bought now: why its button is disabled, on hover. The row's own line was removed 2026-12-28 (Ashot). */
export const DCA_GOLD_UNAVAILABLE_REASON = "PAXG can\u2019t be bought right now.";
/** …because the token check says it cannot be sold (owner, 2026-12-29: "say that currently PAXG is not sellable, that's why you can't buy it"). */
export const DCA_GOLD_CANT_SELL_REASON = "PAXG purchases are paused because it can\u2019t be sold right now.";
/** APPROVED 2026-12-24 ("wording ok"). Not enough USDC for the PAXG part: like SOL's. */
export const DCA_GOLD_NEEDS_USDC_REASON = "Add {amount} of USDC to your wallet to buy PAXG.";
/** The PAXG row while the USDC does not cover SOL and PAXG together (owner, 2026-12-24: "sol should be the priority"). APPROVED 2026-12-24: "wording is ok". */
export const DCA_GOLD_AFTER_SOL_NOTE = "Your USDC goes to SOL first. PAXG needs {amount} on top of that.";
/**
 * The purchase was not opened, or not sent: the plan is not what this page showed. Said IN THE PLAN, on the PAXG row, by what
 * happened — never as a snackbar (APPROVED 2026-12-29: "yes, build the full version for both, wording ok and remove snackbars").
 */
export const GOLD_NOT_OPENED_TEXT = {
  skipped: "You already skipped PAXG in this plan.",
  confirming: "Another purchase is still being confirmed.",
  changed: "Your plan has changed. Check it before you buy PAXG.",
} as const;
/** "bought" has no line: the row says "Allocated" (owner, 2026-12-29). */
export type GoldNotOpenedWhy = keyof typeof GOLD_NOT_OPENED_TEXT | "bought";
/** The server could not be asked whether PAXG was already bought. Owner's wording, 2026-12-29. */
export const GOLD_PURCHASE_NOT_CHECKED_TEXT = "Can’t check your plan. Try again.";
/** APPROVED 2026-12-24 ("all approved"), buying PAXG in the app. SOL's own sentence, for PAXG: the purchase has left the wallet. */
export const DCA_GOLD_CONFIRMING_NOTE = "Your PAXG purchase was sent and is being confirmed.";
/** APPROVED 2026-12-28 ("yes, build the blockchain check with the backup text, wording ok"): the same row a few minutes later, when neither the blockchain nor the wallet could say how it ended. */
export const DCA_GOLD_UNCLEAR_NOTE = "We couldn\u2019t confirm your PAXG purchase yet. This can take up to 24 hours.";
/** Ashot's own words, 2026-12-28 ("have just…"): that purchase, 24 hours later. PAXG can be bought again, and nobody could say how the first one ended. */
export const DCA_GOLD_LEFT_UNCLEAR_NOTE = "We couldn\u2019t verify your last PAXG purchase.";
/** Ashot's own words, 2026-12-28: the same, while SOL is still to be bought and the USDC does not cover both. In place of DCA_GOLD_AFTER_SOL_NOTE. */
export const DCA_GOLD_LEFT_UNCLEAR_AFTER_SOL_NOTE = "We couldn\u2019t verify your last PAXG purchase. After buying SOL, you\u2019ll need another {amount} for PAXG.";
/** APPROVED 2026-12-28 ("yes, build the SOL message too, wording ok"): the monthly plan's last SOL purchase bought nothing. */
export const DCA_SOL_LAST_FAILED_NOTE = "Your last SOL purchase didn\u2019t go through.";
/** APPROVED 2026-12-28 ("yes, build the failed purchase message, wording ok"): the last PAXG purchase bought nothing. */
export const DCA_GOLD_LAST_FAILED_NOTE = "Your last PAXG purchase didn\u2019t go through.";
export const DCA_GOLD_LAST_FAILED_AFTER_SOL_NOTE = "Your last PAXG purchase didn\u2019t go through. After buying SOL, you\u2019ll need another {amount} for PAXG.";
/** APPROVED 2026-12-24 ("all approved"). One purchase at a time: why SOL's or PAXG's button waits while the other is being confirmed. */
export const DCA_OTHER_PURCHASE_REASON = "Your other purchase is still being confirmed.";
/** APPROVED 2026-12-29 ("yes idea 1 sounds good"). SOL's button while a PAXG purchase holds the LAST period open: its SOL cannot be bought any more. */
export const DCA_NEXT_PLAN_WAITS_REASON = "Your next plan opens once your PAXG purchase is confirmed.";
/** APPROVED 2026-12-28 ("yes, change the hover text for both, wording ok"): the other purchase is finished, and the wallet's new balance is not here yet. */
export const DCA_BALANCE_UPDATING_REASON = "Updating your balance. This can take up to 3 minutes.";
/** APPROVED 2026-12-24 ("all approved"). The PAXG purchase's review, SOL's own words. {contribution} is "$1,000 monthly contribution". */
export const DCA_GOLD_REVIEW_TITLE = "Buy PAXG";
export const DCA_GOLD_REVIEW_WHY = "This is the PAXG part of your {contribution}: {amount} of USDC from your wallet, swapped for PAXG. Only USDC above your Safety Buffer is used.";
/** APPROVED 2026-12-24 ("all approved"). Its place in "Your plan needs 701 USDC: …". */
export const GET_USDC_GOLD_PART = "{amount} to buy PAXG";
/** APPROVED 2026-12-24 ("wording ok"). RWA reached the target after this contribution was split. */
export const DCA_GOLD_TARGET_REACHED_REASON = "Your RWA share has reached your target.";
/** APPROVED 2026-12-24 ("wording ok"). The button that skips the PAXG part, and how a skipped part reads. */
export const DCA_GOLD_SKIP_LABEL = "Skip";
export const DCA_GOLD_SKIPPED_LABEL = "Skipped";
/** APPROVED 2026-12-28 ("yes, build it for occasional plans, wording ok"). On the card, when PAXG is all that is left and RWA is at its target. */
export const DCA_GOLD_SKIP_TO_FINISH_TEXT = "Your RWA share has reached your target. Skip PAXG to finish this contribution.";
/** APPROVED 2026-12-28 ("yes, add the info icon to both, wording ok"). Beside "Skipped" when it cannot be taken back; at the target: DCA_GOLD_TARGET_REACHED_REASON. */
export const DCA_GOLD_SKIPPED_RWA_OFF_INFO = "RWA is switched off in your goal.";
/** The icon's name for screen readers. */
export const DCA_GOLD_SKIPPED_INFO_LABEL = "Why PAXG is skipped";
/** APPROVED 2026-12-24 ("wording ok"). The review's words for how PAXG is bought, beside "Buy SOL with USDC in your wallet." */
export const DCA_GOLD_HOW_TEXT = "Buy PAXG with USDC in your wallet.";
/** APPROVED 2026-12-28 ("yes, wording ok, add it to the Buy PAXG review too"). Why a PAXG purchase is $500, in the plan's review and in the "Buy PAXG" one. {max} is the purchase limit. */
export const DCA_GOLD_LIMIT_INFO = "Each PAXG purchase is limited to {max}. The PAXG market on Solana is small, so a larger purchase could get a worse price.";
/** APPROVED 2026-12-28 (E40, "wording ok"). Beside a PAXG amount lowered during the month, because less is missing to the RWA target. */
export const DCA_GOLD_CUT_INFO = "This was {planned}. You only need {amount} more to reach your RWA target, so the other {rest} stays in your wallet as USDC.";
export const DCA_GOLD_LIMIT_INFO_LABEL = "Why {max}";
/**
 * APPROVED 2026-12-28 ("yes, build the grey PAXG row, wording ok"). Behind the info icon of the grey PAXG row, while the price of the
 * PAXG held could not be loaded. The second sentence only while it is true: once a part is bought, or USDC was added, the amounts are fixed.
 */
export const DCA_GOLD_NO_PRICE_INFO = "We couldn\u2019t load the PAXG price, so PAXG isn\u2019t in this plan.";
export const DCA_GOLD_NO_PRICE_RETURNS = "If the price comes back before you buy anything, PAXG will be added.";
/** APPROVED 2026-12-29 ("yes, build the grey row for both, wording ok"): the same row, PAXG's part being too small for a purchase… */
export const DCA_GOLD_SMALL_INFO = "PAXG\u2019s part is {part}, but the smallest purchase is {min}. PAXG joins your plan once its part adds up to {min}.";
/**
 * APPROVED 2026-12-30 ("Keeps its $50"): the same row, PAXG's part being large enough for a purchase, but SOL keeps its $50 and the
 * contribution does not cover both. {part} is the PAXG amount that could not be bought.
 * APPROVED 2026-12-31 ("4. agree"): the same sentence with the right name. {asset} is exactly SOL, BTC or ETH: the ONE part that
 * would fall under $50. With two or more such parts this sentence is not used ("covers both" would be untrue): the one below is.
 */
export const DCA_GOLD_KEEPS_CRYPTO_INFO = "PAXG\u2019s part is {part}, but buying it would leave less than $50 for {asset}. PAXG joins your plan when your contribution covers both.";
/**
 * APPROVED 2026-12-31 ("Yes, I approve"): the same row when TWO OR MORE of the plan's crypto parts (SOL, BTC, ETH) would fall
 * under $50. It names none of them. Until this answer that plan's review had no PAXG row. Exactly one part: the sentence above.
 */
export const DCA_GOLD_KEEPS_CRYPTO_PARTS_INFO = "PAXG\u2019s part is {part}, but buying it would leave less than $50 for another part of your plan. PAXG joins your plan when your contribution covers them all.";
/** …and RWA switched on after something was bought in this plan. */
export const DCA_GOLD_NEXT_PLAN_INFO = "You already bought part of this plan, so its amounts can\u2019t change. PAXG will join your next plan.";
/** …or after its USDC arrived, or while its SOL purchase is being confirmed ("yes, add the row for both situations, wording ok"). */
export const DCA_GOLD_STARTED_INFO = "This plan has already started, so its amounts can\u2019t change. PAXG will join your next plan.";
/**
 * APPROVED 2026-12-29 ("yes, build the hover texts and closing review, wording ok"): ending an occasional plan whose next one waits for
 * more USDC (no amount in the goal); then "a snackbar should just say Plan discarded." The hover texts of its two buttons, and what is said once the review has closed.
 */
export const DCA_DISCARD_HINT = "Removes this plan. Your USDC stays in your wallet. A new plan opens when more USDC arrives.";
export const DCA_SKIP_REST_HINT = "What you\u2019ve already invested stays invested. The remaining parts are dropped. A new plan opens when more USDC arrives.";
export const DCA_DISCARDED_TOAST = "Plan discarded.";
export const DCA_REST_SKIPPED_TOAST = "Remaining parts skipped.";
/** Read aloud for that icon. */
export const DCA_GOLD_NO_PRICE_INFO_LABEL = "Why PAXG isn\u2019t in this plan";
/** APPROVED 2026-12-24 ("wording ok"). The three shares in the review: "61% crypto / 35% stablecoin / 4% RWA". */
export const DCA_THREE_SHARES_TEXT = "{crypto}% crypto / {stable}% stablecoin / {rwa}% RWA";
/**
 * APPROVED 2026-12-28 ("2. Agree"). While RWA is under its target, in place of "This keeps your portfolio at your recommended …
 * allocation." (that it is said: his answer 8, 2026-12-24). Until then: "Once RWA reaches its target, your recommended allocation is {shares}." The
 * Rebalance card and the Dashboard bars show the three shares from the start now (GOLD_THREE_PART_RECORD), so "once" was untrue.
 */
export const DCA_THREE_SHARES_TOWARD_TEXT = "This moves your portfolio toward your recommended {shares} allocation.";

/*
 * RWA TARGET, STAGE 6 (2026-12-24) — THE SUGGESTED GOLD SALE. APPROVED 2026-12-24 ("wording ok"), except the lines still marked PROPOSED: the strings in this block,
 * modelled on the Rebalance card's own sentences. Reachable only while GOLD_CLASS_ENABLED (wallet/goldClass.ts) AND
 * GOLD_SALE_SUGGESTION_ENABLED (swapQuote/goldSaleSwapRule.ts) are on AND the user has an RWA target — both are off, so no
 * user sees any of this today. {current} and {target} have one decimal; {amount} is a dollar figure. The title is
 * Rebalance's own, and "Current RWA allocation" is the row approved on 2026-12-23.
 */
/** APPROVED 2026-12-24 ("wording ok"). The sale reaches the target. */
export const GOLD_SALE_FULL_DESCRIPTION = "RWA makes up {current}% of your portfolio, above your {target}% target. Swap {amount} of PAXG to USDC to reach your target.";
/** APPROVED 2026-12-24 ("wording ok"). The 1% cost limit stops the sale before the target. */
export const GOLD_SALE_PARTIAL_DESCRIPTION = "RWA makes up {current}% of your portfolio, above your {target}% target. Swap {amount} of PAXG to USDC to move closer to your target. A larger swap would cost more than 1% right now.";
/** APPROVED 2026-12-24 ("all approved"). All of one token account is suggested and more PAXG sits in another: closer to the target, not at it. */
export const GOLD_SALE_ONE_ACCOUNT_DESCRIPTION = "RWA makes up {current}% of your portfolio, above your {target}% target. Swap {amount} of PAXG to USDC to move closer to your target.";
/** APPROVED 2026-12-24 ("all approved"). The card's own line, like "Swap $5,520 of SOL to USDC". */
export const GOLD_SALE_IMPACT_TEXT = "Swap {amount} of PAXG to USDC";
/**
 * THE SAME LINE WITH NO AMOUNT, for the greyed card shown while another asset has no price (REBALANCE_UNPRICED_RWA_DESCRIPTION,
 * REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION). APPROVED 2026-12-31 — the owner, on review case G16, where that card read only
 * "RWA is above your target.": "in G16 the Rebalance Your Allocation card text 'RWA is above your target.' looks strange and
 * incomplete"; shown this line without an amount, the answer: "it should be similar to other rebalance cards, including the
 * description + actionable text". No figure: none can be trusted while a value is missing. NOT on the crypto / stablecoin
 * greyed card ("Your allocation may be off target."): that one names no direction, and no line was approved for it.
 *
 * AMENDED 2026-12-31, LATER THAT DAY — ON EVERY GREYED PAXG SALE CARD, and renamed (it was REBALANCE_UNPRICED_RWA_IMPACT_TEXT: it is
 * no longer only the unpriced card's). The owner was shown, as item 2 of three: "the other greyed PAXG cards: the cards where the
 * sale can't happen right now: cost over 1%, no quote, PAXG frozen, can't be sold, couldn't check. Today they show only the
 * description. My suggestion is to add the same amount-less line to all of them: 'RWA makes up 12.2% of your portfolio, above your
 * 4.0% target.' + bold 'Swap PAXG to USDC'. And for Crypto Only: 'Your investment method is Crypto Only, but PAXG makes up 4.0% of
 * your portfolio.' + bold 'Swap PAXG to USDC'. I'd leave the amount out because in these states the size that can actually be sold
 * isn't known: the 1% cost limit decides it. The reasons on the Review hover stay as they are." The owner answered:
 * "1. Agree\n2. Agree\n3. Agree". So the line is on the greyed card of suggestions/goldSaleSuggestion.ts too (GOLD_SALE_BLOCKED_DESCRIPTION,
 * GOLD_SALE_OFF_BLOCKED_DESCRIPTION, and REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION while another asset has no price). Descriptions and
 * hover reasons as they were. The crypto / stablecoin greyed card got a line of its own the same day ("3. Agree"):
 * REBALANCE_UNPRICED_ALLOCATION_IMPACT_TEXT.
 */
export const GOLD_SALE_IMPACT_TEXT_NO_AMOUNT = "Swap PAXG to USDC";
/**
 * THE GREYED PAXG CARD'S DESCRIPTION while RWA is above its target and another asset has no price. Until 2026-12-31 it read
 * "RWA is above your target." and was declared with the other unpriced-Rebalance sentences (REBALANCE_UNPRICED_REASON); moved
 * here because it names the sale now. AMENDED 2026-12-31 — the owner, after the action line above was added: "let's update the
 * description to 'RWA is above your target. We\u2019ll suggest how much PAXG to swap to USDC once all your assets have a price.'"
 * No figure: none can be trusted while a value is missing. The action line above stays; the Crypto Only description
 * (REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION) and the crypto / stablecoin one (REBALANCE_UNPRICED_ALLOCATION_DESCRIPTION) did not change.
 * (LATER THAT DAY the crypto / stablecoin one was amended by the owner too: see its declaration.)
 */
export const REBALANCE_UNPRICED_RWA_DESCRIPTION = "RWA is above your target. We\u2019ll suggest how much PAXG to swap to USDC once all your assets have a price.";
/** APPROVED 2026-12-24 ("wording ok"). No sale can be suggested: the greyed card, and its two reasons. */
export const GOLD_SALE_BLOCKED_DESCRIPTION = "RWA makes up {current}% of your portfolio, above your {target}% target.";
/**
 * APPROVED 2026-12-25 ("wording ok"): the same card for a user with RWA switched off ("if rwa is off, let's tell
 * user to sell his paxg"). "Crypto Only" is the Goal page's own Method.
 */
export const GOLD_SALE_OFF_DESCRIPTION = "Your investment method is Crypto Only, but PAXG makes up {current}% of your portfolio. Swap {amount} of PAXG to USDC.";
export const GOLD_SALE_OFF_PARTIAL_DESCRIPTION = "Your investment method is Crypto Only, but PAXG makes up {current}% of your portfolio. Swap {amount} of PAXG to USDC. A larger swap would cost more than 1% right now.";
/**
 * APPROVED 2026-12-31 (the owner: "approve"). GOLD_SALE_OFF_PARTIAL_DESCRIPTION for the sale that goes ahead while ANOTHER asset has
 * no price: no percentage, because the portfolio's value is not all known. Put to the owner for "when the 1% cost limit makes the
 * sale smaller", as applying "only to Crypto Only users who hold PAXG while another asset has no price"
 * (wallet/goldClass.ts, RWA_OFF_SALE_UNPRICED_RECORD.textsApproved20261231). A sale that is not cut keeps
 * REBALANCE_UNPRICED_RWA_OFF_DESCRIPTION alone.
 */
export const GOLD_SALE_OFF_UNPRICED_PARTIAL_DESCRIPTION = "Your investment method is Crypto Only, but you hold PAXG. A larger swap would cost more than 1% right now.";
export const GOLD_SALE_OFF_BLOCKED_DESCRIPTION = "Your investment method is Crypto Only, but PAXG makes up {current}% of your portfolio.";
export const GOLD_SALE_OVER_LIMIT_REASON = "Swapping PAXG to USDC would cost more than 1% right now.";
/** The same, found out only when Swap was pressed (its title and the purchase's own line: SWAP_CONFIRM_GOLD_OVER_LIMIT_TITLE). */
export const SWAP_CONFIRM_GOLD_SALE_OVER_LIMIT_DESC = "Swapping PAXG to USDC would cost more than 1% right now. Your funds haven\u2019t moved.";
export const GOLD_SALE_NO_QUOTE_REASON = "We couldn\u2019t get a quote for PAXG right now.";
/** APPROVED 2026-12-28 ("yes, build the greyed-out card, wording ok"): the same greyed card when the PAXG cannot be moved. */
export const GOLD_SALE_FROZEN_REASON = "Your PAXG is frozen by its issuer, so it can\u2019t be sold right now.";
/** The PAXG row in Liquid Assets, any share. Asked for 2026-12-28 ("add a note on the PAXG row when it's frozen"); words APPROVED the same day ("yes, wording ok"). */
export const GOLD_FROZEN_ROW_NOTE = "Frozen by its issuer";
export const GOLD_SALE_BLOCKED_REASON = "PAXG can\u2019t be sold right now.";
export const GOLD_SALE_NOT_CHECKED_REASON = "We couldn\u2019t check whether your PAXG can be sold right now.";
/** APPROVED 2026-12-24 ("wording ok"). One more row in the review ("Estimated cost" removed 2026-12-28: the Swap Route part gives the live cost). */
/** APPROVED 2026-12-28 ("yes, add the hover text, wording ok"): on hover, while the sale card's button spins. */
export const GOLD_SALE_CONFIRMING_NOTE = "Your PAXG sale was sent and is being confirmed.";
export const GOLD_SALE_AFTER_LABEL = "RWA allocation after swap";

/*
 * RWA BELOW ITS TARGET, NO CONTRIBUTION (2026-12-28, goldTopUpSuggestion.ts). Two cards, one at a time. {current} and {target}
 * have one decimal. The purchase's title and its review rows are the approved ones of the plan's purchase and the PAXG swap.
 */
/** APPROVED 2026-12-28 ("yes, build both now, wording ok"). */
export const GOLD_TOP_UP_PARTIAL_DESCRIPTION = "RWA makes up {current}% of your portfolio, below your {target}% target. Swap {amount} of USDC to PAXG to move closer to your target.";
/** APPROVED 2026-12-28 ("yes to all three, wording ok"): the same sentence when the amount does reach the target, with the ending the other Rebalance cards have. */
export const GOLD_TOP_UP_FULL_DESCRIPTION = "RWA makes up {current}% of your portfolio, below your {target}% target. Swap {amount} of USDC to PAXG to reach your target.";
/** APPROVED 2026-12-28 ("yes to all three, wording ok"): the card's own line, like "Swap $5,520 of SOL to USDC". */
export const GOLD_TOP_UP_IMPACT_TEXT = "Swap {amount} of USDC to PAXG";
/** APPROVED 2026-12-28 ("yes, build both now, wording ok"). Its button is the On Track cards' "Review Goal". */
export const GOLD_ADD_CONTRIBUTION_DESCRIPTION = "RWA makes up {current}% of your portfolio, below your {target}% target. Add a monthly contribution to your goal so your plan can buy PAXG.";
/** APPROVED 2026-12-28 ("yes to all three, wording ok"): the card's title. */
export const GOLD_ADD_CONTRIBUTION_TITLE = "Add a Monthly Contribution";

/* The Portfolio's Unstake / Withdraw reviews. A stake account is always acted on whole — no amount is typed. */
/*
 * THE NATIVE-STAKE ROW'S STAKE MORE (Ashot, 2026-12-05: "the same as Kamino") — a typed amount, straight to the wallet
 * (no review step). Unstake keeps its picker of whole stakes. The rules are in stakeAmountEntry.
 */
export const STAKE_ROW_STAKE_LABEL = "Stake More";
export const STAKE_ROW_STAKE_TITLE = "Stake More SOL";
export const stakeRowStakeDescription = (validator: string): string => `Stake SOL natively with ${validator}. It stays in a stake account only your wallet controls.`;
/** Beside the field: what can be staked (the 0.1 SOL reserve is already left out). */
export const stakeAvailableText = (sol: string): string => `Available: ${sol} SOL`;
export const STAKE_MAX_ACCESSIBLE_NAME = "Stake all the SOL available";
export const STAKE_INVALID_AMOUNT_TEXT = "Enter a number, like 2 or 2.5.";
export const STAKE_BELOW_MIN_TEXT = "The minimum is 1 SOL.";
export const stakeTooMuchText = (sol: string): string => `You can stake up to ${sol} SOL. 0.1 SOL stays in your wallet for fees.`;
/**
 * A disabled Stake More, on hover and focus (Ashot, 2026-12-05; shortened to his wording 2026-12-07). `needed`: 1 SOL
 * (the minimum) + the 0.1 SOL fee reserve + the new stake account's deposit, rounded UP to 0.0001 SOL.
 */
export const stakeMoreUnavailableTooltip = (needed: string): string => `You need at least ${needed} SOL in your wallet to stake more.`;
export const stakePreparingLabel = (kind: "stake" | "unstake" | "withdraw"): string => (kind === "stake" ? "Preparing Stake" : kind === "unstake" ? "Preparing Unstake" : "Preparing Withdrawal");
export const STAKE_UNSTAKE_REVIEW_TITLE = "Unstake SOL";
export const STAKE_WITHDRAW_REVIEW_TITLE = "Withdraw SOL";
/**
 * The Unstake review's description, two lines (wording by Ashot, 2026-12-01).
 * `count` — how many stake accounts can be unstaked. With one there is nothing to select, so the first
 * line says what happens instead. `periodAbout` — how long the unstaking period is estimated to take
 * ("about 1 day"), from the LIVE epoch length; with no live figure the sentence names no time.
 */
export const stakeUnstakeIntro = (count: number, periodAbout?: string | null): string => {
  // One stake: nothing to choose — one sentence (Ashot, 2026-12-01). Without a live figure it names no time.
  if (count === 1) {
    return periodAbout
      ? `Your entire stake will be unstaked and is expected to be ready to withdraw in ${periodAbout}.`
      : "Your entire stake will be unstaked and is expected to be ready to withdraw after the unstaking period.";
  }
  const first = "Select one or more stakes. Each selected stake will be unstaked in full.";
  const second = periodAbout
    ? `Your SOL will become available after the unstaking period, estimated at ${periodAbout}.`
    : "Your SOL will become available after the unstaking period.";
  return `${first}\n${second}`;
};
/**
 * A staked row that is cooling down (Ashot, 2026-12-01): a disabled button, and an info icon beside it.
 * `readyIn` — the time left in the current epoch ("~14 hours"); `within` — one epoch's length ("~1 day"),
 * used when the time left is not known. With neither, no time is named.
 */
export const STAKE_COOLING_LABEL = "Unstaking";
/** The row's chip for stake that is not active yet: "Activating ~14 hours" (Ashot, 2026-12-02). The stake list's word too. */
export const STAKE_ACTIVATING_LABEL = "Activating";
/**
 * The Portfolio row's ONE chip (Ashot, 2026-12-02): one stake with an update → its own words; several → "N updates".
 * Clicking it opens the stake list. Drafted wording for the count and the screen-reader sentence.
 */
export type StakeRowUpdateKey = "activating" | "unstaking" | "ready";
export const stakeRowUpdateLabel = (key: StakeRowUpdateKey): string =>
  key === "activating" ? STAKE_ACTIVATING_LABEL : key === "unstaking" ? STAKE_COOLING_LABEL : "Ready to withdraw";
/**
 * A time on a chip, short (Ashot, 2026-12-02): "~14 hours" → "~14h", "~1.5 days" → "~1.5d", "up to ~1 day" → "up to ~1d",
 * "less than an hour" → "<1h". Tooltips and screen readers keep the long form.
 */
export const stakeShortDuration = (text: string | null | undefined): string | null =>
  text ? text.replace(/less than an hour/, "<1h").replace(/ hours?\b/, "h").replace(/ days?\b/, "d") : null;
/** Two or three KINDS of update: "2 updates", "3 updates". */
export const stakeRowUpdatesLabel = (count: number): string => `${count} ${count === 1 ? "update" : "updates"}`;
/** "3 updates: 1 activating, 2 unstaking, 1 ready to withdraw. View stakes" (a count per KIND), or — one kind — its words and time. */
export const stakeRowUpdatesAccessibleName = (keys: readonly StakeRowUpdateKey[], endsIn: string | null, within: string | null): string => {
  const kinds = (["activating", "unstaking", "ready"] as const).filter((k) => keys.includes(k));
  if (kinds.length === 1) {
    const k = kinds[0];
    const when = k === "activating" ? stakeListStatusDetail("activating", endsIn, within) : k === "unstaking" ? stakeListStatusDetail("unstaking", endsIn, within) : null;
    return `${stakeRowUpdateLabel(k)}${when ? `. ${when}` : ""}. View stakes`;
  }
  const n = (k: StakeRowUpdateKey) => keys.filter((x) => x === k).length;
  const parts = ([["activating", "activating"], ["unstaking", "unstaking"], ["ready", "ready to withdraw"]] as const)
    .filter(([k]) => n(k) > 0).map(([k, words]) => `${n(k)} ${words}`);
  return `${stakeRowUpdatesLabel(kinds.length)}: ${parts.join(", ")}. View stakes`;
};
/*
 * STAKED JUP — the Portfolio row of a wallet that already has some (jupStake.ts, 2026-12-17). Its "Unstaking ~5d" and
 * "Ready to withdraw" chips are the staked-SOL row's words.
 */
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The chip in the last two minutes of an unstake. */
export const JUP_STAKE_ALMOST_READY_LABEL = "Almost ready to withdraw";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The grey line under the amount. `amount`: "300". */
export const jupStakePartialNote = (amount: string): string => `Includes ${amount} JUP in a separate unstake`;
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The same line when nothing else is left in the stake. */
export const JUP_STAKE_ALL_IN_PARTIAL_NOTE = "All of it is in separate unstakes";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). What a screen reader calls the info icon beside the estimated APY. */
export const JUP_STAKE_APY_INFO_ARIA = "About this estimated APY";
/** The estimated APY's tooltip — the owner's own words (2026-12-18), wherever the estimate is shown (the row, the drawer,
 * Stake More, the position review). AMENDED 2026-12-18: was "Estimated. Jupiter pays 50 million JUP to stakers every
 * quarter. We divide a year of that by all the JUP staked now. The rate changes as more or less JUP is staked, and Jupiter
 * hasn't confirmed rewards after 2026. Rewards are paid in JUP, and you have to claim them on Jupiter each quarter."
 * "2026" is JUP_STAKING_REWARDS.confirmedThrough. */
export const JUP_STAKE_APY_INFO =
  "Estimated annual rate. It varies with the total JUP staked. Claim JUP rewards on Jupiter each quarter. Rewards after 2026 are unconfirmed.";
/*
 * STAKED JUP: ADD, UNSTAKE, CANCEL UNSTAKING, WITHDRAW — the row's menu and its dialogs (2026-12-17; "Unstake all sounds
 * good to me"). Keys: the action's own name (jupStakeContracts). Where a step has the same words on every flow ("Waiting
 * for Wallet", the declined sentence, "View on Solscan"…), those are used. `jup`: "6,410.03"; `wait`: jupStakeWaitText.
 * APPROVED by Ashot (2026-12-17; approved 2026-12-18): every string from here to the end of JUP_STAKE_PLAN_NOTICE.
 * AMENDED 2026-12-18 (aligned with SOL staking): where the staked-SOL row, drawer and dialogs already have the words, those
 * are used (each place below says which); the strings added that day are marked APPROVED by Ashot (2026-12-18; approved 2026-12-18).
 */
type JupStakeCopyAction = "add" | "unstake" | "cancel_unstake" | "withdraw";
/**
 * Each dialog's main button — the staked-SOL dialogs' words (stakeContinueLabel); Cancel Unstaking is JUP's own.
 * AMENDED 2026-12-18 (aligned with SOL staking): Add's button is "Stake", as on Stake More SOL. In the row's menu the
 * item is STAKE_ROW_STAKE_LABEL ("Stake More"), and the menu items' screen-reader names are built as the SOL row's are
 * ("Unstake JUP staked with Jupiter"), so the separate JUP_STAKE_ACTION_ACCESSIBLE_NAME is retired.
 */
export const JUP_STAKE_ACTION_LABEL: Readonly<Record<JupStakeCopyAction, string>> = {
  add: stakeContinueLabel("stake"), unstake: stakeContinueLabel("unstake"), cancel_unstake: "Cancel Unstaking", withdraw: stakeContinueLabel("withdraw"),
};
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). Greyed menu items: why, on hover and focus. Withdraw while it waits
 * says the staked-SOL row's "Ready in ~5 days"; under two minutes Cancel and Withdraw say JUP_STAKE_ALMOST_READY_LABEL. */
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18): "to stake more", not "to add", now that the item is "Stake More" (SOL's
 * greyed Stake More says "…in your wallet to stake more."). */
export const JUP_STAKE_ADD_NEEDS_JUP = "You need at least 1 JUP in your wallet to stake more.";
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18): as above. */
export const JUP_STAKE_ADD_UNSTAKING = "Cancel unstaking to stake more.";
export const JUP_STAKE_ADD_NOT_STAKED = "This JUP is no longer staked.";
export const JUP_STAKE_NOTHING_TO_UNSTAKE = "Nothing left to unstake.";
export const JUP_STAKE_PARTIAL_FIRST = "Finish your separate unstake on Jupiter first.";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The row's grey chip once the wait is over but a separate unstake is
 * still open — not the blue "Ready to withdraw": Withdraw stays greyed until it is finished (screens review). Its
 * tooltip is JUP_STAKE_PARTIAL_FIRST. */
export const JUP_STAKE_WAITING_ON_PARTIAL_LABEL = "Waiting on separate unstake";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The Withdraw dialog's banner: claimed rewards go into the stake, and
 * Jupiter's claim can turn the lock back on. AMENDED 2026-12-18 (aligned with SOL staking): the "Ready to withdraw" chip
 * now opens the stake drawer, as SOL's does, and has no tooltip (SOL's chips have none, 2026-12-02); the same banner sits
 * in that drawer while the JUP is ready to withdraw. */
export const JUP_STAKE_WITHDRAW_FIRST_HEADING = "Withdraw before claiming rewards.";
export const JUP_STAKE_WITHDRAW_FIRST_BODY = "Claiming first may lock this JUP again.";
/** How long unstaking takes, in whole days (hours under a day), rounded up: "7 days"; and before a noun: "7-day". */
const jupStakeWait = (seconds: number): [number, string] => (seconds >= 86_400 ? [Math.ceil(seconds / 86_400), "day"] : [Math.max(1, Math.ceil(seconds / 3_600)), "hour"]);
export const jupStakeWaitText = (seconds: number): string => { const [n, unit] = jupStakeWait(seconds); return `${n} ${unit}${n === 1 ? "" : "s"}`; };
const jupStakeWaitAdjective = (seconds: number): string => jupStakeWait(seconds).join("-");
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The dialogs' titles. The pattern of "Unstake SOL" / "Withdraw SOL".
 * APPROVED by Ashot (2026-12-18; approved 2026-12-18): Add's is "Stake More JUP", as Stake More SOL's (STAKE_ROW_STAKE_TITLE). */
export const JUP_STAKE_ACTION_TITLE: Readonly<Record<JupStakeCopyAction, string>> = {
  add: "Stake More JUP", unstake: "Unstake JUP", cancel_unstake: "Cancel Unstaking", withdraw: "Withdraw JUP",
};
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18). The main button while a plan is prepared: SOL's stakePreparingLabel
 * ("Preparing Stake", "Preparing Unstake", "Preparing Withdrawal"), and Cancel Unstaking's own. */
export const JUP_STAKE_PREPARING_CANCEL = "Preparing Cancellation";
export const jupStakePreparingLabel = (action: JupStakeCopyAction): string =>
  action === "cancel_unstake" ? JUP_STAKE_PREPARING_CANCEL : stakePreparingLabel(action === "add" ? "stake" : action);
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The dialogs' first lines. */
export const jupStakeAddDescription = (waitSeconds: number): string =>
  `The JUP you add is locked with the rest. To take it out, you unstake, wait ${jupStakeWaitText(waitSeconds)}, then withdraw.`;
export const jupStakeUnstakeDescription = (jup: string, waitSeconds: number): string =>
  `All ${jup} of your staked JUP will start unstaking. In about ${jupStakeWaitText(waitSeconds)} you can withdraw it here.`;
/** With a separate unstake open, "withdraw it here" would not be true yet: jupStakeAlsoPartial says what comes first. */
export const jupStakeUnstakeDescriptionWithPartial = (jup: string, waitSeconds: number): string =>
  `All ${jup} of your staked JUP will start unstaking. It takes about ${jupStakeWaitText(waitSeconds)}.`;
export const jupStakeCancelDescription = (waitSeconds: number): string =>
  `Your JUP goes back to being staked. The time you've already waited is lost: unstaking again starts a new ${jupStakeWaitAdjective(waitSeconds)} wait.`;
export const JUP_STAKE_WITHDRAW_DESCRIPTION = "Your JUP has finished unstaking. All of it returns to your wallet.";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). Lines with a link: `phrase` is the part of `text` that is the link. */
export const jupStakeAlsoPartial = (jup: string): { text: string; phrase: string } => ({
  text: `You also have ${jup} JUP in a separate unstake. Withdraw that on Jupiter first, then withdraw the rest here.`, phrase: "Withdraw that on Jupiter",
});
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The Unstake dialog's banner, and its link. */
export const JUP_STAKE_CLAIM_FIRST_HEADING = "Claim your rewards first.";
export const JUP_STAKE_CLAIM_FIRST_BODY = "You can't claim while unstaking.";
export const JUP_STAKE_CLAIM_LINK = "Claim on Jupiter";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). The link in a notice that sends the user to Jupiter's staking page. */
export const JUP_STAKE_SITE_LINK = "Open Jupiter's site";
export const jupStakeNewTabName = (label: string): string => `${label} (opens in a new tab)`;
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18). Stake More's Max button, for a screen reader — SOL's pattern
 * (STAKE_MAX_ACCESSIBLE_NAME, "Stake all the SOL available"). Was "Add all the JUP in your wallet" (2026-12-17). */
export const JUP_STAKE_MAX_ACCESSIBLE_NAME = "Stake all the JUP available";
/** The review: its title, and its lines. AMENDED 2026-12-18 (aligned with SOL staking): the staked-SOL review's own words
 * (stakeSubpageTitle, stakeAmountLabel) — "Review Stake", "You stake". Cancel Unstaking's are JUP's own (NEW WORDING —
 * for Ashot's review, 2026-12-17). */
export const JUP_STAKE_REVIEW_TITLE: Readonly<Record<JupStakeCopyAction, string>> = {
  add: stakeSubpageTitle("stake"), unstake: stakeSubpageTitle("unstake"), cancel_unstake: "Review Cancellation", withdraw: stakeSubpageTitle("withdraw"),
};
export const JUP_STAKE_AMOUNT_LABEL: Readonly<Record<JupStakeCopyAction, string>> = {
  add: stakeAmountLabel("stake"), unstake: stakeAmountLabel("unstake"), cancel_unstake: "You stake again", withdraw: stakeAmountLabel("withdraw"),
};
export const JUP_STAKE_AFTER_LABEL = "Staked after";
export const JUP_STAKE_READY_LABEL = "Ready to withdraw";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). JUP_STAKE_READY_LABEL's place while a separate unstake is open: when the
 * wait ends the JUP is still not ready to withdraw here — the separate unstake comes first (screens review). */
export const JUP_STAKE_WAIT_ENDS_LABEL = "Unstaking ends";
export const jupStakeAround = (day: string): string => `Around ${day}`;
export const JUP_STAKE_SOL_RETURNED_LABEL = "SOL returned";
export const JUP_STAKE_SOL_DEPOSIT_LABEL = "SOL deposit";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). On the review when its figures are not the ones shown before. */
export const JUP_STAKE_CHANGED_NOTICE = { heading: "The figures have changed", body: "Your staked JUP changed since we last showed it. Check the new figures before you approve." } as const;
/** It landed: the title and the line above the amount. AMENDED 2026-12-18 (aligned with SOL staking): the staked-SOL
 * endings' own words (stakeCompleteTitle, stakeCompleteLabel) — "Staking Confirmed", "You staked", "Withdrawal Complete".
 * Cancel Unstaking's are JUP's own (approved by Ashot, 2026-12-18). */
export const JUP_STAKE_DONE_TITLE: Readonly<Record<JupStakeCopyAction, string>> = {
  add: stakeCompleteTitle("stake"), unstake: stakeCompleteTitle("unstake"), cancel_unstake: "Unstaking Canceled", withdraw: stakeCompleteTitle("withdraw"),
};
export const JUP_STAKE_DONE_LABEL: Readonly<Record<JupStakeCopyAction, string>> = {
  add: stakeCompleteLabel("stake"), unstake: stakeCompleteLabel("unstake"), cancel_unstake: "Staked again", withdraw: stakeCompleteLabel("withdraw"),
};
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18). Under the amount once it landed — one sentence each, the pattern of SOL's
 * stakeCompleteNote. Stake More: what is staked in all now (Stake More JUP has no review step, so "Staked after" moves
 * here). `total`: "6,660.03". `about`: "about 7 days" (epochEndsInText of the time left), or null. */
export const jupStakeAddDoneBody = (total: string): string => `It's staked with the rest of your JUP: ${total} JUP in all.`;
export const jupStakeUnstakeDoneBody = (about: string | null): string => `Your JUP will be ready to withdraw ${about ? `in ${about}` : "when unstaking ends"}.`;
/** With a separate unstake open the JUP is not ready to withdraw here when the wait ends: what comes first. */
export const jupStakeUnstakeDoneBodyWithPartial = (about: string | null): string =>
  `Your unstaking ends ${about ? `in ${about}` : "soon"}. Withdraw your separate unstake on Jupiter first, then the rest here.`;
export const JUP_STAKE_CANCEL_DONE_BODY = "Your JUP is no longer unstaking.";
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18): SOL's "The SOL is back in your wallet." */
export const JUP_STAKE_WITHDRAW_DONE_BODY = "The JUP is back in your wallet.";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). Cancel Unstaking's title on every ending where nothing was done: declined,
 * not sent, refused by the chain, expired. AMENDED 2026-12-18 (aligned with SOL staking): Stake More, Unstake and
 * Withdraw take SOL's own titles for these (stakeFailureCopy: "Unstake Canceled", "Your Unstake Wasn’t Sent", …). */
export const JUP_STAKE_CANCEL_NOT_DONE_TITLE = "Unstaking Not Canceled";
/** APPROVED by Ashot (2026-12-18; approved 2026-12-18). The stake drawer (aligned with SOL staking): the chip of the row for JUP in
 * separate unstakes (started on Jupiter; their end dates are not read, so no time and no "Unstaking"), and that row's More
 * button. `amount`: "300.00". */
export const JUP_STAKE_SEPARATE_UNSTAKE_LABEL = "Separate unstake";
export const jupStakeSeparateMoreLabel = (amount: string): string => `More actions for the ${amount} JUP in a separate unstake`;
/** "Your JUP", not "your staked JUP": after a failed Withdraw it is unstaked, after a failed Cancel it is unstaking (screens review). */
export const JUP_STAKE_CHAIN_FAILED = "It didn't go through. Your JUP is unchanged; the network fee was charged.";
/** APPROVED by Ashot (2026-12-17; approved 2026-12-18). Why there is nothing to approve. `site`: with a link to vote.jup.ag.
 * Keys: the server's refusals (JupStakeRefusal) and our own. */
export type JupStakeNoticeKey =
  | "disabled" | "no_position" | "nothing_to_unstake" | "already_unstaking" | "not_unstaking" | "almost_ready" | "wait_over" | "cooling_down" | "partial_unstake_open"
  | "not_enough_jup" | "not_enough_sol" | "jup_account_unusable" | "simulation_failed" | "unavailable" | "check_failed";
export const JUP_STAKE_PLAN_NOTICE: Readonly<Record<JupStakeNoticeKey, { heading: string; body: string; site?: boolean }>> = {
  disabled: { heading: "Not available right now", body: "You can do this on Jupiter's site.", site: true },
  no_position: { heading: "No staked JUP found", body: "We couldn't find staked JUP in your wallet. Refresh the dashboard and try again." },
  nothing_to_unstake: { heading: "Nothing left to unstake", body: "What's left is in separate unstakes. You can finish them on Jupiter's site.", site: true },
  already_unstaking: { heading: "Already unstaking", body: "This JUP has already started unstaking. Refresh the dashboard to see when it's ready." },
  not_unstaking: { heading: "Not unstaking", body: "This JUP is staked, not unstaking. Refresh the dashboard and try again." },
  almost_ready: { heading: "Almost ready to withdraw", body: "It's too late to cancel: your JUP will be free in a moment, and canceling now could start the whole wait again." },
  wait_over: { heading: "Finished unstaking", body: "This JUP has finished unstaking. Refresh the dashboard, then withdraw it." },
  cooling_down: { heading: "Not ready yet", body: "This JUP is still unstaking. Refresh the dashboard to see when it's ready." },
  partial_unstake_open: { heading: "Finish your separate unstake first", body: "Some of your JUP is in a separate unstake. Withdraw that on Jupiter's site first, then withdraw the rest here.", site: true },
  not_enough_jup: { heading: "Not enough JUP", body: "Only the JUP in your wallet's main JUP account can be added, and it holds less than this. Try a smaller amount." },
  not_enough_sol: { heading: "Not enough SOL", body: "Your wallet doesn't have enough SOL to cover this. Add a little SOL and try again." },
  jup_account_unusable: { heading: "Can't withdraw to this wallet", body: "Your wallet's main JUP account now belongs to another wallet, so the JUP would go there. Nothing moved." },
  simulation_failed: { heading: "Jupiter can't do this right now", body: "We tried it out first and Jupiter's program refused it. Nothing moved." },
  unavailable: { heading: "Couldn't prepare it", body: "We couldn't prepare this right now. Nothing moved. Try again in a moment." },
  check_failed: { heading: "Not sent", body: "We couldn't verify the transaction, so we didn't send it to your wallet." },
};
export const stakeCoolingInfo = (readyIn: string | null, within: string | null): string =>
  readyIn ? `Estimated ready in ${readyIn}` : within ? `Estimated ready within ${within}` : "Ready when the current epoch ends";
/** What follows the label on the row's chip: "Unstaking ~14 hours". Unknown time left → "up to ~1 day"; neither → no detail. */
export const stakeCoolingChipDetail = (readyIn: string | null, within: string | null): string | null =>
  readyIn ?? (within ? `up to ${within}` : null);
/**
 * The Portfolio's stake list (Ashot, 2026-12-01): a staked row opens a drawer listing every stake behind
 * it, each with its status and — while it is on its way somewhere — when it should get there.
 * `endsIn` is the time left in the current epoch ("~14 hours"); `within` one epoch's length ("~1 day"),
 * used when the time left is not known. Reviewed by Ashot 2026-12-01.
 */
export const STAKE_LIST_TITLE = "Stakes";
export const STAKE_LIST_TOTAL_LABEL = "Total";
export const STAKE_LIST_VALUE_LABEL = "Value";
export const STAKE_LIST_APY_LABEL = "APY";
export const STAKE_LIST_CLOSE_LABEL = "Close stakes";
/** The More button beside one stake: "More actions for the 5.6118 SOL stake 2Qx9…emEK". */
export const stakeListMoreLabel = (amount: string, symbol: string, address: string): string => `More actions for the ${amount} ${symbol} stake ${stakeAccountShort(address)}`;
/** One of its items, named for assistive technology: "Unstake the 5.6118 SOL stake 2Qx9…emEK". */
export const stakeListActionLabel = (action: string, amount: string, symbol: string, address: string): string => `${action} the ${amount} ${symbol} stake ${stakeAccountShort(address)}`;
/** The row's accessible name as something that opens: "View stakes for SOL (Jupiter)". */
export const stakeListOpenLabel = (asset: string, protocol?: string): string => `View stakes for ${asset}${protocol ? ` (${protocol})` : ""}`;
export type StakeListStatusKey = "activating" | "active" | "unstaking" | "ready" | "inactive" | "unknown";
/** The chip beside a stake. "unknown" has none: nothing is said that the read did not establish. */
export const stakeListStatusLabel = (status: StakeListStatusKey): string | null =>
  ({ activating: STAKE_ACTIVATING_LABEL, active: "Active", unstaking: STAKE_COOLING_LABEL, ready: "Ready to withdraw", inactive: "Not staked", unknown: null })[status];
/** Under the chip, only for a stake that is on its way: "Active in ~14 hours" / "Ready in ~14 hours" (the chip above it says Unstaking). */
export const stakeListStatusDetail = (status: StakeListStatusKey, endsIn: string | null, within: string | null): string | null => {
  if (status === "activating") return endsIn ? `Active in ${endsIn}` : within ? `Active within ${within}` : "Active when the current epoch ends";
  if (status === "unstaking") return endsIn ? `Ready in ${endsIn}` : within ? `Ready within ${within}` : "Ready when the current epoch ends";
  return null;
};
export const STAKE_WITHDRAW_INTRO = "Your unstaked SOL has finished cooling down. Withdrawing returns it to your wallet.";
export const STAKE_SELECT_LEGEND = "Stake to unstake";
/** One transaction holds at most this many; the rest can be unstaked right after. */
export const stakeSelectLimitNote = (max: number): string => `You can unstake up to ${max} at a time.`;
/** "2Qx9…emEK" — enough of a stake account's address to tell two apart. */
export const stakeAccountShort = (address: string): string => (address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address);
/** The stake list's address link: "View stake account 2Qx9…emEK on Solscan (opens in a new tab)". */
export const stakeAccountSolscanLabel = (address: string): string => `View stake account ${stakeAccountShort(address)} on Solscan (opens in a new tab)`;

/**
 * The snackbar after Dismiss on an observation (2026-12-07): "Suggestion dismissed for 1 day" — for Forever just
 * "Suggestion dismissed" (it still returns if the positions change, so "forever" would not be true).
 */
export const dismissedToastText = (durationLabel: string | null): string =>
  durationLabel ? `Suggestion dismissed for ${durationLabel}` : "Suggestion dismissed";

/* ------------------------------------------------------------------ *
 * LST ADD / CONVERT TO SOL — the Portfolio row of JitoSOL, mSOL, bSOL or JupSOL (2026-12-10). A swap through the
 * app's own swap flow (Jupiter vs Raydium, cheaper wins); the amount screen is the lending one's. Written to mirror
 * those lines; tested and adjusted by Ashot 2026-12-10, reviewed 2026-12-11. No vetting line (Ashot, 2026-12-10).
 * ------------------------------------------------------------------ */
export type LstCopyKind = "add" | "convert";
export const LST_ROW_ADD_LABEL = "Add";
export const LST_ROW_CONVERT_LABEL = "Convert to SOL";
export const lstSwapTitle = (kind: LstCopyKind, symbol: string): string => (kind === "add" ? `Add ${symbol}` : `Convert ${symbol} to SOL`);
export const lstSwapDescription = (kind: LstCopyKind, symbol: string): string =>
  kind === "add" ? `Swap SOL from your wallet for ${symbol}.` : `Swap ${symbol} back to SOL in your wallet.`;
/** The primary button on the amount screen. */
export const lstContinueLabel = (kind: LstCopyKind): string => (kind === "add" ? "Add" : "Convert");
/** Beside the field: "Available: 2.4500 SOL" (spare SOL) / "Available: 1.2345 JitoSOL". */
export const lstAvailableText = (kind: LstCopyKind, tokens: string, symbol: string): string => `Available: ${tokens} ${kind === "add" ? "SOL" : symbol}`;
export const LST_INVALID_AMOUNT_TEXT = "Enter a number, like 0.5 or 1.25.";
/** "The minimum is 0.0527 SOL (about $3)." — below it, network fees are more than the swap's cost limit allows. */
export const lstBelowMinText = (kind: LstCopyKind, minTokens: string, symbol: string, withUsd: boolean): string =>
  `The minimum is ${minTokens} ${kind === "add" ? "SOL" : symbol}${withUsd ? " (about $3)" : ""}.`;
export const lstTooMuchText = (kind: LstCopyKind, tokens: string, symbol: string): string =>
  kind === "add" ? `You can add up to ${tokens} SOL. 0.1 SOL stays in your wallet for fees.` : `You have ${tokens} ${symbol}.`;
export const lstMaxAccessibleName = (kind: LstCopyKind, symbol: string): string => (kind === "add" ? "Use all the SOL you can add" : `Convert all your ${symbol}`);
/** The Min chip, left of Max (Ashot, 2026-12-11): fills in the smallest amount a swap can take. */
export const LST_MIN_LABEL = "Min";
export const lstMinAccessibleName = (minTokens: string, unit: string): string => `Use the minimum, ${minTokens} ${unit}`;
/** Hovering a greyed Add: why it cannot be used. */
/**
 * Hovering a greyed Add: the SOL the wallet needs — the 0.1 SOL reserve plus the minimum swap. SOL only, no dollar
 * figure: the dollar value moves with the price (Ashot, 2026-12-11).
 */
/**
 * Add greyed on a Sanctum-list token (Sanctum Part 2, Ashot 2026-12-14: "Healthy pools only") — the hover says why.
 * NEW WORDING, for Ashot's review.
 */
export const LST_ADD_BLOCKED_TOOLTIP: Readonly<Record<"deposits_closed" | "pool_unchecked", string>> = {
  deposits_closed: "Lido stopped taking deposits on Solana in 2023, so stSOL can’t be added to.",
  pool_unchecked: "We couldn’t confirm this token’s staking pool is being kept up to date, so adding to it isn’t available.",
};
/** The drawer a liquid staking token row opens (LstHoldingDrawer, 2026-12-14) — the stake list's words, for one holding. */
export const lstHoldingOpenLabel = (symbol: string, sub: string | undefined): string => `Show your ${symbol}${sub ? ` (${sub})` : ""}`;
export const lstHoldingDialogLabel = (symbol: string): string => `Your ${symbol}`;
export const lstHoldingMoreLabel = (amount: string, symbol: string): string => `More actions for ${amount} ${symbol}`;
export const lstHoldingSolscanLabel = (symbol: string): string => `View ${symbol} on Solscan (opens in a new tab)`;
export const lstAddUnavailableTooltip = (neededSol: string): string => `You need at least ${neededSol} SOL in your wallet to add. 0.1 SOL stays there for fees.`;
/** When the route comparison refused this amount as too costly: it is too small for the network fee. */
export const LST_TOO_SMALL_HEADING = "This amount is too small to swap";
export const LST_TOO_SMALL_BODY = "Network fees would be more than 0.5% of it. Try a larger amount. No transaction was submitted.";
/**
 * When a Convert is refused for its cost and the cost is NOT mainly the network fee (lstSwapRefusal → "too_costly";
 * the hSOL test, 2026-12-16: ~0.85% price impact at any size, its only pool trading below fair value) — the too-small
 * words above would be untrue there: a larger amount costs the same share. Numbers from the comparison when it has
 * them (the cheapest route's estimated total cost, and the limit that applied); otherwise the same words without them.
 * APPROVED by the owner 2026-12-16 ("wording is good"). AMENDED 2026-12-16: was "NEW WORDING — for review (2026-12-16)."
 */
export const LST_TOO_COSTLY_HEADING = "Converting now would cost too much";
/** APPROVED by the owner 2026-12-16 ("wording is good"). AMENDED 2026-12-16: was "NEW WORDING — for review (2026-12-16)." */
export const lstTooCostlyBody = (symbol: string, costPct: string | null, capPct: string | null): string =>
  costPct != null && capPct != null
    ? `Selling ${symbol} right now would cost about ${costPct}% of its value, above our ${capPct}% limit. Its market is trading below its value; try again later. No transaction was submitted.`
    : `Selling ${symbol} right now would cost more than our limit allows. Its market is trading below its value; try again later. No transaction was submitted.`;
/*
 * AMENDED 2026-12-18 (owner decision, stSOL exit item 3 "LARGE AMOUNTS", Ashot in chat: "yes"): for stSOL ONLY, the
 * too-costly body above — approved 2026-12-16 — is replaced, because its discount will not close by waiting. Its old text,
 * which every other token keeps unchanged:
 *   "Selling stSOL right now would cost about {costPct}% of its value, above our {capPct}% limit. Its market is trading below its value; try again later. No transaction was submitted."
 *   "Selling stSOL right now would cost more than our limit allows. Its market is trading below its value; try again later. No transaction was submitted."
 * The endings are the owner's: "…Try a smaller amount." on the Convert screen (the Portfolio row), "…Convert part of it
 * from your Portfolio instead." on the exit card (it converts the whole balance; there is no amount field).
 * APPROVED by the owner 2026-12-18 ("wording is good"; was NEW WORDING for his review): the sentence, from brief.md.
 * AMENDED 2026-12-18 (Ashot: "from the banners, remove: Try a smaller amount. No transaction was submitted. and Convert
 * part of it from your Portfolio instead. No transaction was submitted."): the banner is the sentence alone, the same on
 * the row and the card. `_place` is kept so the callers did not change.
 */
export const stsolTooCostlyBody = (costPct: string | null, capPct: string | null, _place: "row" | "card"): string =>
  costPct != null && capPct != null
    ? `Selling this much stSOL at once would cost about ${costPct}% of its value, above our ${capPct}% limit.`
    : "Selling this much stSOL at once would cost more than our limit allows.";
/** The swap review's total-cost row (an LST exit's confirm, 2026-12-16). APPROVED by the owner 2026-12-16 ("wording is good"). AMENDED 2026-12-16: was "NEW WORDING — for review (2026-12-16)." */
export const SWAP_CONFIRM_TOTAL_COST_LABEL = "Total cost";

/*
 * ORCA ROW / WITHDRAW / ADD (2026-12-15, orcaExecutionDecision) — a held Orca Whirlpool position's row: an "Out of
 * range" chip, Withdraw and Add in its More menu (Manage stays, for Orca's own site), greyed with the reason on a
 * locked or bundled position. The dialogs follow Meteora's and reuse its approved wording wherever that wording does
 * not name Meteora (the percentages, "You receive ~", "Review Withdrawal", "Review Add", the endings); only what is
 * below is new.
 * APPROVED by the owner 2026-12-15 (reviewed screen by screen).
 * AMENDED 2026-12-15: was "NEW WORDING — for Ashot's review (2026-12-15)." The owner reviewed every Orca screen
 * ("everything else looks good"); the one exception is ORCA_OTHER_SOL_TOOLTIP below, which was not shown on screen.
 */
export const ORCA_WITHDRAW_LABEL = "Withdraw";
export const ORCA_ADD_LABEL = "Add";
/** The row's chip while the pool's price is outside the position's range (it earns no fees then). */
export const ORCA_OUT_OF_RANGE_LABEL = "Out of range";
/** The chip's tooltip (2026-12-15, the owner: say what it means on hover). APPROVED by the owner 2026-12-15 (reviewed screen by screen).
 * AMENDED 2026-12-15: was "NEW WORDING — for review (2026-12-15)." */
export const ORCA_OUT_OF_RANGE_TOOLTIP = "Today’s price is outside this position’s price range, so it earns no fees until the price returns to its range.";
/** Withdraw and Add greyed on a row (hover and focus say why); Manage stays. */
export const ORCA_BLOCKED_REASON: Readonly<Record<"locked" | "bundled", string>> = {
  locked: "This position is locked. Manage it on Orca.",
  bundled: "This position is part of a bundle. Manage it on Orca.",
};
/**
 * The Withdraw field is in dollars (2026-12-15, the owner): typed outside what the position can pay. The largest is
 * Max. The smallest is a sliver of the position — on Orca plus the unclaimed fees (they come with every withdrawal);
 * on Meteora without them (only Max collects them). AMENDED 2026-12-15: the comment named Orca's rule only.
 * APPROVED by the owner 2026-12-15 (reviewed screen by screen). AMENDED 2026-12-15: was "NEW WORDING — for review (2026-12-15)."
 */
export const withdrawUsdRangeText = (min: string, max: string): string => `Enter an amount from ${min} to ${max}.`;
/** AMENDED 2026-12-15 (the owner: "align Meteora to it as well"): the same approved words now serve Meteora's dollar
 * field too, under the venue-neutral name above; Orca's name is kept as an alias (unchanged wording). */
export const orcaWithdrawUsdRangeText = withdrawUsdRangeText;
/**
 * Meteora's dollar field, an amount between the largest partial withdrawal and Max: only Max collects the unclaimed
 * fees, so nothing in between can be paid.
 * APPROVED by the owner 2026-12-16 ("wording is good"). AMENDED 2026-12-16: was "NEW WORDING — for review (2026-12-15)."
 */
export const meteoraWithdrawUsdGapText = (partialMax: string, max: string): string =>
  `Enter up to ${partialMax}, or use Max to withdraw everything with its unclaimed fees (${max}).`;
export const orcaWithdrawTitle = (pair: string): string => `Withdraw from ${pair}`;
export const orcaWithdrawDescription = (pair: string): string => `Take liquidity out of your ${pair} position on Orca. Its unclaimed fees come with it.`;
/** The review: the part of what comes back that is unclaimed fees ("0.031 SOL + 7.94 USDC"). */
export const ORCA_FEES_INCLUDED_LABEL = "Unclaimed fees included";
/**
 * The review of a withdrawal that closes the position: the wallet's SOL change beyond the SOL the pool pays, before
 * the network fee. Deliberately NOT Meteora's "Position deposit returned": the figure is measured from the try-out,
 * not the deposit itself. It is the position's deposit coming back, PLUS any wrapped SOL the wallet already held (the
 * plan unwraps it, with that account's own deposit), LESS the deposit for any token account the withdrawal has to
 * open — and the browser cannot tell those parts apart, so the label claims no more than the figure is (review
 * finding 6). The tooltip says what is in it.
 * AMENDED 2026-12-15: was "NEW WORDING — for review (2026-12-15)." for both. The LABEL is approved; the TOOLTIP is
 * not — the owner's review found the line had no tooltip on screen ("other sol returned doesn't have a tooltip"), so
 * he has not seen its text. It stays for review until he has seen it in the info icon.
 * Label: APPROVED by the owner 2026-12-15 (reviewed screen by screen).
 * AMENDED 2026-12-16: the tooltip is now approved too (the owner, 2026-12-16: "wording is good").
 */
export const ORCA_OTHER_SOL_LABEL = "Other SOL returned";
/** APPROVED by the owner 2026-12-16 ("wording is good"). AMENDED 2026-12-16: was "NEW WORDING — for review (2026-12-15): not yet seen by the owner (see above)." */
export const ORCA_OTHER_SOL_TOOLTIP =
  "The position’s deposit comes back when it closes. This figure also counts any wrapped SOL you already held, less the deposit for any new token account.";
/** The review: a reward collected with a full withdrawal ("JUP reward you receive"). */
export const orcaRewardLabel = (symbol: string): string => `${symbol} reward you receive`;
export const orcaAddTitle = (pair: string): string => `Add to ${pair}`;
export const orcaAddDescription = (pair: string): string =>
  `Add to your ${pair} position on Orca. It keeps its price range, so the second amount follows from the first.`;
/** Under the greyed field of the token that cannot go in while the price is outside the range. */
export const ORCA_ADD_FIELD_NOT_TAKEN = "Can’t go in right now";
/** Adding while the price is outside the range: said on the amount screen and again on the review. */
export const ORCA_ADD_OUT_OF_RANGE_NOTE = {
  heading: "This position is out of range",
  body: "What you add earns no fees until the price returns to its range.",
} as const;
/** The review: the most the transaction can take if the pool's price moves before it lands (the estimate plus 1%). */
export const ORCA_ADD_CAP_LABEL = "At most, if the price moves";
export const orcaAddDoneBody = (pair: string): string => `Your ${pair} position on Orca now holds more.`;
export const ORCA_NO_WALLET = { heading: "Wallet not connected", body: "Reconnect your wallet to continue." } as const;
export type OrcaNoticeKey =
  | "disabled" | "no_position" | "bundled" | "locked" | "nft_outside_wallet_account" | "unsupported_token" | "rewards_do_not_fit" | "nothing_to_withdraw"
  | "over_limit" | "wrong_side" | "nothing_to_add" | "price_moved" | "not_enough_funds" | "simulation_failed" | "unavailable" | "check_failed";
const ORCA_NOTICE_SHARED = {
  no_position: { heading: "Position not found", body: "We couldn’t find this position in your wallet. Refresh the dashboard and try again." },
  bundled: { heading: "This position is part of a bundle", body: "Bundled positions can’t be changed here. You can manage it on Orca’s own site." },
  locked: { heading: "This position is locked", body: "A locked position can’t be changed here. You can manage it on Orca’s own site." },
  nft_outside_wallet_account: { heading: "Position held in another account", body: "This position isn’t in your wallet’s main account for it, so it can’t be changed here. You can manage it on Orca’s own site." },
  unsupported_token: { heading: "This pool isn’t supported here", body: "One of its tokens has transfer rules we don’t handle. You can manage the position on Orca’s own site." },
  price_moved: { heading: "The price moved", body: "The pool’s price moved while we prepared this. Try again." },
  simulation_failed: { heading: "Orca turned this down", body: "We tried it first and Orca refused it, so nothing was sent. You can manage the position on Orca’s own site." },
} as const;
export const ORCA_PLAN_NOTICE: Readonly<Record<"withdraw" | "add", Readonly<Record<OrcaNoticeKey, { heading: string; body: string }>>>> = {
  withdraw: {
    ...ORCA_NOTICE_SHARED,
    disabled: { heading: "Withdraw isn’t available right now", body: "In-app withdrawals from Orca are switched off. You can withdraw on Orca’s own site." },
    rewards_do_not_fit: { heading: "Too many rewards for one withdrawal", body: "Closing this position means collecting three rewards first, which doesn’t fit one transaction. Try a smaller percentage, or withdraw on Orca’s own site." },
    nothing_to_withdraw: { heading: "Nothing to withdraw", body: "That percentage is too small to take anything out. Try a larger one." },
    over_limit: { heading: "Withdrawal unavailable", body: "We couldn’t prepare this withdrawal right now. Try again in a moment." },
    wrong_side: { heading: "Withdrawal unavailable", body: "We couldn’t prepare this withdrawal right now. Try again in a moment." },
    nothing_to_add: { heading: "Withdrawal unavailable", body: "We couldn’t prepare this withdrawal right now. Try again in a moment." },
    not_enough_funds: { heading: "Not enough SOL for the fee", body: "Your wallet needs a little SOL to pay the network fee." },
    unavailable: { heading: "Withdrawal unavailable", body: "We couldn’t prepare this withdrawal right now. Try again in a moment." },
    check_failed: { heading: "Withdrawal not sent", body: "We couldn’t verify this withdrawal, so we didn’t send it to your wallet." },
  },
  add: {
    ...ORCA_NOTICE_SHARED,
    disabled: { heading: "Add isn’t available right now", body: "In-app adding to Orca is switched off. You can add on Orca’s own site." },
    rewards_do_not_fit: { heading: "Add unavailable", body: "We couldn’t prepare this right now. Try again in a moment." },
    nothing_to_withdraw: { heading: "Add unavailable", body: "We couldn’t prepare this right now. Try again in a moment." },
    over_limit: { heading: "More than you can spare", body: "That amount needs more than your spare funds. Try a smaller amount, or Max." },
    wrong_side: { heading: "Only one token can go in", body: "Today’s price is outside this position’s range. Enter the other token instead." },
    nothing_to_add: { heading: "Nothing to add", body: "That amount is too small to add. Try a larger amount." },
    not_enough_funds: { heading: "Not enough in your wallet", body: "Your wallet doesn’t hold enough for this add. Try a smaller amount." },
    unavailable: { heading: "Add unavailable", body: "We couldn’t prepare this right now. Try again in a moment." },
    check_failed: { heading: "Add not sent", body: "We couldn’t verify this add, so we didn’t send it to your wallet." },
  },
};
/** An Add opened with no wallet connected. */
export const ORCA_ADD_NO_WALLET = { heading: "Connect your wallet", body: "Connect the wallet that holds this position to add to it." } as const;

/*
 * ORCA EXIT CARD (2026-12-15, orcaExitSuggestion) — the Meteora exit card's twin for a held Orca Whirlpool position:
 * the same "You hold" / "Safety review" / "Not passed" facts, the same Keep menu, "Unclaimed fees" and "Withdraw All"
 * (those reuse the approved LST_EXIT_* and METEORA_EXIT_* wording, which does not name a venue). Only what is below is
 * new. The description says "its tokens", not "both tokens": a position whose price has left its range holds one.
 * APPROVED by the owner 2026-12-15 (reviewed screen by screen).
 * AMENDED 2026-12-15: was "NEW WORDING — for Ashot's review (2026-12-15)."
 */
export const ORCA_EXIT_CATEGORY_TITLE = "Withdraw from Orca";
export const ORCA_EXIT_DEFAULT_REASON = "You hold an Orca liquidity position, and Orca didn’t pass our safety review.";
export const orcaExitTitle = (pair: string): string => `Withdraw ${pair} from Orca`;
/** AMENDED 2026-12-15 (the owner): no score in the description — the review shows it. */
export const orcaExitDescription = (pair: string): string =>
  `Orca didn’t pass our safety review. Withdraw your ${pair} position to get its tokens back in your wallet.`;
export const orcaExitImpact = (tokens: string): string => `Withdraw ${tokens}`;
/**
 * The Safety review fact's tooltip (value: lstExitScoreValue(6.71), subValue LST_EXIT_NOT_PASSED). APPROVED by the
 * product owner 2026-12-15 (the Orca vetting amendment: score, result reason and tooltip as written) — verbatim from
 * the review's rows_final.json → tooltip (wealthsmith-port/tools/vetting-2026-12-15-orca), 175 characters.
 * AMENDED 2026-12-15: was "Liquidity pools carry impermanent-loss risk, more so in a concentrated price range. We
 * couldn’t verify who controls program upgrades." (from the 2026-08-11 reason; the upgrade key is now proven to be a
 * multisig, and the program lost its verified build with the 2026-10-15 upgrade). Only this tooltip is approved here;
 * the rest of the exit card's wording above is still for review.
 * AMENDED 2026-12-15: the rest of the exit card's wording is now approved too (the owner's screen-by-screen review).
 */
export const ORCA_EXIT_SAFETY_TOOLTIP =
  "A liquidity position can end up worth less than holding the two tokens and needs active management. Orca’s program was upgraded in Oct 2026 and no longer has a verified build.";
export const orcaExitKeepAccessibleName = (pair: string): string =>
  `Keep your ${pair} position on Orca: choose for how long. The suggestion returns earlier if the position changes a lot.`;
export const orcaExitKeepItemName = (pair: string, label: string, forever: boolean): string =>
  forever ? `Keep ${pair} on Orca until the position changes` : `Keep ${pair} on Orca for ${label}`;

/* ------------------------------------------------------------------------------------------------------------------ *
 * SAFETY BUFFER MOVE (product decision 2026-12-16, directUsdcLendingBufferFullAmendment; Very High since 2026-12-25). For Medium/High, the Safety
 * Buffer card that finds USDC in an unvetted Kamino vault becomes an in-app move in two steps (two wallet approvals):
 * withdraw everything from the vault, then deposit only the buffer gap into Kamino SOL/BTC lending. The rest stays in
 * the wallet as USDC above the buffer. Every string in this block: APPROVED by Ashot (2026-12-17).
 * ------------------------------------------------------------------------------------------------------------------ */
/** APPROVED by Ashot (2026-12-17). The card's title. */
export const BUFFER_MOVE_CARD_TITLE = "Move Your Safety Buffer USDC to Kamino SOL/BTC";
/** APPROVED by Ashot (2026-12-17). The card's button (opens the review; it moves nothing). */
export const BUFFER_MOVE_CARD_CTA = "Review Move";
/** The review's title — UNCHANGED: the existing (approved) title of this review, kept for both variants. */
export const BUFFER_MOVE_MODAL_TITLE = "Move Your Safety Buffer USDC";
/** APPROVED by Ashot (2026-12-17). The review's primary button: opens step 1. */
export const BUFFER_MOVE_CONTINUE_LABEL = "Start Step 1";
/** APPROVED by Ashot (2026-12-17). After step 1 landed: opens step 2. */
export const BUFFER_MOVE_STEP2_CTA = "Continue to Step 2";
/** APPROVED by Ashot (2026-12-17). Put in front of each step's own title ("Step 1 of 2 · Review Withdrawal"). */
export const bufferMoveStepPrefix = (step: 1 | 2): string => `Step ${step} of 2 · `;
/**
 * APPROVED by Ashot (2026-12-17). The card's description. `deposit` and `stays` are formatted amounts
 * ("$2,000"); `stays` null when nothing is left over (the vault holds no more than the gap).
 */
export const bufferMoveCardDescription = (o: { detected: string; product: string; protocol: string; deposit: string; stays: string | null }): string =>
  `We found ${o.detected} in ${o.product} on ${o.protocol}, which has not yet passed WealthSmith's vetting for Safety Buffer use. ` +
  (o.stays
    ? `Move it out, put ${o.deposit} into Kamino SOL/BTC lending, where it counts toward your Safety Buffer, and keep the other ${o.stays} in your wallet.`
    : `Move it out and put all of it into Kamino SOL/BTC lending, where it counts toward your Safety Buffer.`);
/**
 * APPROVED by Ashot (2026-12-17), aligned to the approved withdrawal. AMENDED 2026-12-17: was the owner's
 * approved "Your {detected} in {product} on {protocol} hasn't passed our vetting for Safety Buffer use, so it doesn't count
 * toward your buffer. Move it in two steps, each approved in your wallet." — replaced on his request to align every
 * Safety Buffer review to the withdrawal's. `stays`: "3,000 USDC", or null when nothing stays.
 */
export const bufferMoveModalIntro = (stays: string | null): string =>
  `This position is excluded from your Safety Buffer. Move it in two steps, each approved in your wallet.` +
  (stays ? ` The other ${stays} stays in your wallet.` : "");
/** APPROVED by Ashot (2026-12-17). Under "Withdrawal Complete" after step 1, above "Continue to Step 2". */
export const bufferMoveStep2Note = (deposit: string, stays: string | null): string =>
  stays
    ? `Next, deposit ${deposit} into Kamino SOL/BTC lending, where it counts toward your Safety Buffer. The other ${stays} stays in your wallet.`
    : `Next, deposit ${deposit} into Kamino SOL/BTC lending, where it counts toward your Safety Buffer.`;
/**
 * APPROVED by Ashot (2026-12-17). The honest line under any step-2 ending that did not deposit (declined,
 * expired, failed, not enough USDC/SOL). (The "skipped" ending it was also the body of is gone — owner, 2026-12-17.) After step 1 the USDC is in the wallet,
 * where it already counts toward the buffer — so it is the Earn Yield card, not the buffer card, that offers the deposit.
 */
export const BUFFER_MOVE_STEP2_ENDING_NOTE =
  "Your USDC is in your wallet and counts toward your Safety Buffer. You can put it into Kamino later from the Earn Yield on USDC suggestion.";
/* WITHDRAW ONLY (owner decision 2026-12-17: "yes, make all three changes"): a profile that may not lend (Low, Very Low,
 * Very High, or none recognized) is never sent to Kamino SOL/BTC. Its card withdraws to the wallet: in the app, with one
 * approval, or on Kamino where the app cannot reach the position. */
/** The owner's own wording (2026-12-17, second version). The withdraw-only review's heading. `detected`: "5,000 USDC", or "USDC" when the amount is not known. */
export const bufferWithdrawModalTitle = (detected: string): string => `Withdraw ${detected}`;
/** The owner's own wording (2026-12-17, second version). The withdraw-only review's body. */
export const bufferWithdrawModalIntro = (token: string): string =>
  `This position is excluded from your Safety Buffer. Once the ${token} is in your wallet, it will count toward your buffer.`;
/** The owner's own labels (2026-12-17). The withdraw-only review's four cards, in this order. */
export const BUFFER_WITHDRAW_AMOUNT_LABEL = "You Withdraw";
/** AMENDED 2026-12-17: was "Withdraw From" — the owner: "Withdraw From can become From", as on the withdrawal step. */
export const BUFFER_WITHDRAW_FROM_LABEL = "From";
export const BUFFER_WITHDRAW_CURRENT_LABEL = "Current Buffer";
export const BUFFER_WITHDRAW_AFTER_LABEL = "After Withdrawal";
/** The owner's own format (2026-12-17): "0.4/6 months", under the buffer's dollars. */
export const bufferCoverageOfTarget = (months: string, targetMonths: string): string =>
  `${months}/${targetMonths} ${targetMonths === "1" ? "month" : "months"}`;
/** APPROVED by Ashot (2026-12-17; he chose option A). At or above the target the fraction ("6/3 months")
 * gives way to the answer, with the months the buffer really covers: "Target reached · 6 months". */
export const bufferCoverageReached = (months: string): string => `Target reached · ${months} ${months === "1" ? "month" : "months"}`;
/** APPROVED by Ashot (2026-12-17). The withdraw-only card's button (opens the review; it moves nothing). */
export const BUFFER_WITHDRAW_CARD_CTA = "Review Withdrawal";
/** APPROVED by Ashot (2026-12-17). The button when the app cannot make the withdrawal itself. */
export const bufferWithdrawOpenLabel = (protocol: string): string => `Open ${protocol}`;
/** APPROVED by Ashot (2026-12-17). The withdraw review when the vault's USDC amount could not be read —
 * the same sentence before and after Try Again (owner, 2026-12-17: "always keep the description the same"). */
export const bufferWithdrawUnreadIntro = (token: string): string =>
  `This position is excluded from your Safety Buffer. We couldn't read how much ${token} is in it right now. Try again in a moment.`;
/** APPROVED by Ashot (2026-12-17). Reads the wallet again; "Checking…" while it does. */
export const BUFFER_READ_RETRY_LABEL = "Try Again";
export const BUFFER_READ_RETRYING_STATUS = "Checking…";

/* ALIGNED SAFETY BUFFER REVIEWS (owner, 2026-12-17: "align all other safety buffer modals to the one we just approved").
 * Every Safety Buffer review reads like the approved withdrawal: a heading that names the action and the amount, one or
 * two short sentences, then four cards — what moves, from where, Current Buffer, and the buffer after — in the default
 * colour, with no "Excluded" table. Every string in this block: APPROVED by Ashot (2026-12-17). */
/** APPROVED by Ashot (2026-12-17). Top-up review heading: "Add 1,000 USDC" / "Add at least 500 USDC". */
export const bufferAddTitle = (amount: string, atLeast: boolean): string => (atLeast ? `Add at least ${amount}` : `Add ${amount}`);
/** APPROVED by Ashot (2026-12-17). */
export const BUFFER_ADD_AMOUNT_LABEL = "You Add";
/** APPROVED by Ashot (2026-12-17). */
export const BUFFER_AFTER_ADDING_LABEL = "After Adding";
/** APPROVED by Ashot (2026-12-17). The top-up's source when it is bought: MoonPay, with its logo. */
export const BUFFER_MOONPAY_VALUE = "MoonPay";
/** APPROVED by Ashot (2026-12-17). The sentence every top-up review ends on. */
export const BUFFER_ADD_COUNTS_SENTENCE = "Once the USDC is in your wallet, it will count toward your buffer.";
/** APPROVED by Ashot (2026-12-17). Top-up review bodies, by case. */
export const bufferAddIntro = (months: string): string =>
  `Your Safety Buffer is below your ${months}-month target. ${BUFFER_ADD_COUNTS_SENTENCE}`;
export const bufferAddRangeIntro = (beingVerified: string, additional: string): string =>
  `Another ${beingVerified} of your stablecoins is still being verified. ${BUFFER_ADD_COUNTS_SENTENCE} You may need up to ${additional} more after verification.`;
/* The plan-backed reviews are about THIS contribution (owner, 2026-12-17, option 1): the button buys the contribution
 * (capped at the gap), not the whole gap; what is still needed afterward is said in the body. They were "Put your next
 * planned contribution into USDC[, then add the rest]. Once the USDC …" — over a button that bought the whole gap. */
/** APPROVED by Ashot (2026-12-17). */
export const BUFFER_ADD_PLAN_INTRO = `Put this contribution into USDC. ${BUFFER_ADD_COUNTS_SENTENCE}`;
/** APPROVED by Ashot (2026-12-17). The owner's option 1 text. `remaining`: "$200". */
export const bufferAddPlanPartialIntro = (remaining: string): string =>
  `Put this contribution into USDC. You'll still need ${remaining} more to reach your target.`;
/** APPROVED by Ashot (2026-12-17). Owner's option 1: under After Adding when some value is still being
 * verified, after the coverage — "2.5/3 months +$500 being verified" (owner, 2026-12-17: no "·"). Never counted, only named. */
export const bufferBeingVerifiedNote = (coverage: string, beingVerified: string): string => `${coverage} +${beingVerified} being verified`;
export const bufferAddFrozenIntro = (frozenClause: string): string => `${frozenClause} ${BUFFER_ADD_COUNTS_SENTENCE}`;
/** APPROVED by Ashot (2026-12-17). The two-step move's review. */
export const bufferMoveTitle = (detected: string): string => `Move ${detected}`;
export const BUFFER_DEPOSIT_AMOUNT_LABEL = "You Deposit";
export const BUFFER_INTO_LABEL = "Into";
export const BUFFER_KAMINO_SOL_BTC_VALUE = "Kamino SOL/BTC lending";
export const BUFFER_AFTER_MOVE_LABEL = "After Move";
