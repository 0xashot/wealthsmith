/**
 * SuggestionCard — per components/suggestion-card.md and
 * patterns/suggestion-flow.md.
 *
 * Pure renderer of Suggestion Engine / Top Pick Logic / Protocol Logic output:
 * - Top Pick badge renders only when `is_top_pick === true` (never decided here).
 * - Locked cards render the lock reason and are not actionable.
 * - Protocol names render with their approved icons, never icon-only.
 * - APY renders exactly as provided ("Unavailable" is displayed, not invented).
 *
 * External protocol handoff (rules/protocol-selection-rules.md, MVP):
 * the CTA is a plain anchor to the fixture's Protocol Logic URL, opening in
 * a new tab with rel="noopener noreferrer". Clicking it only navigates and
 * reports the event upward for a toast — it never executes a transaction,
 * never requests a wallet signature, and never marks the suggestion
 * complete (the card's state is untouched by the click).
 */
import { useId } from "react";
import Badge from "./Badge";
import ButtonIcon from "./ButtonIcon";
import SolStakingComparisonSummary from "./SolStakingComparisonSummary";
import DcaCountdown from "./DcaCountdown";
import type { SuggestionCardState } from "../types/dashboard";
import { resolveTokenIcon } from "../state/iconRegistry";
import type { SolStakingSelectorPresentation } from "../suggestions/solStakingSelectorPresentationTypes";
import shieldCheckUrl from "../../../assets/icons/ui/shield-check.svg";
import circleCheckUrl from "../../../assets/icons/ui/circle-check.svg";
import shieldUrl from "../../../assets/icons/ui/shield.svg";
import fundBufferUrl from "../../../assets/icons/ui/fund-buffer.svg";
import goalUrl from "../../../assets/icons/ui/goal.svg";
import chartPieUrl from "../../../assets/icons/ui/chart-pie.svg";
import coinsUrl from "../../../assets/icons/ui/coins.svg";
import listFilterUrl from "../../../assets/icons/ui/list-filter.svg";
import trendingUpUrl from "../../../assets/icons/ui/trending-up.svg";
import calendarSyncUrl from "../../../assets/icons/ui/calendar-sync.svg";
import slidersHorizontalUrl from "../../../assets/icons/ui/sliders-horizontal.svg";
import trimUrl from "../../../assets/icons/ui/trim.svg";
import flameUrl from "../../../assets/icons/ui/flame.svg";
import externalLinkUrl from "../../../assets/icons/ui/external-link.svg";
import hubbleUrl from "../../../assets/icons/protocol/hubble.svg";
import jitoUrl from "../../../assets/icons/protocol/jito.svg";
import jupiterUrl from "../../../assets/icons/protocol/jupiter.svg";
import kaminoUrl from "../../../assets/icons/protocol/kamino.svg";
import marinadeUrl from "../../../assets/icons/protocol/marinade.svg";
import meteoraUrl from "../../../assets/icons/protocol/meteora.svg";
import ondoUrl from "../../../assets/icons/protocol/ondo.svg";
import orcaUrl from "../../../assets/icons/protocol/orca.svg";
import raydiumUrl from "../../../assets/icons/protocol/raydium.svg";
import sanctumUrl from "../../../assets/icons/protocol/sanctum.svg";
import paxgUrl from "../../../assets/icons/token/paxg.svg";
import blazestakeUrl from "../../../assets/icons/protocol/blazestake.png";

/**
 * Approved MVP protocol icons (assets/icons/icon-registry.json).
 * Per components/suggestion-card.md (Icons): protocol-tied suggestions —
 * structured data carries a protocol decision with a specific destination —
 * use the approved protocol icon, paired with the visible protocol name.
 */
const PROTOCOL_ICONS: Record<string, string> = {
  hubble: hubbleUrl,
  jito: jitoUrl,
  jupiter: jupiterUrl,
  kamino: kaminoUrl,
  marinade: marinadeUrl,
  meteora: meteoraUrl,
  ondo: ondoUrl,
  orca: orcaUrl,
  raydium: raydiumUrl,
  sanctum: sanctumUrl,
  blazestake: blazestakeUrl,
};

/**
 * Generic UI icons — only for suggestions with no protocol identity
 * (generic safety, risk, wallet, or informational suggestions). Keyed by
 * category so it works for both connected and demo ids (e.g. the demo buffer
 * suggestion id is `demo_top_up_safety_buffer`).
 */
const GENERIC_ICONS_BY_CATEGORY: Record<string, string> = {
  safety_buffer: fundBufferUrl,
  allocation: chartPieUrl,
  capital_efficiency: coinsUrl,
  portfolio_health: listFilterUrl,
  contribution_plan: calendarSyncUrl,
};

/**
 * Per-card-TYPE icons, checked before the category map. Needed when two categories share a card category
 * (Position Optimization and Trim are both "portfolio_health") but should show different icons.
 */
const GENERIC_ICONS_BY_TYPE: Record<string, string> = {
  trim_long_tail: trimUrl, // Trim (shares the "portfolio_health" category with Position Optimization)
  sell_left_out: trimUrl, // Sell tokens we do not count — a Trim of them
  burn_left_out: flameUrl, // Burn tokens we do not count that cannot be sold
  review_yield_strategy: slidersHorizontalUrl, // Position Optimization
  dca_completed: circleCheckUrl, // the completed DCA's compact card
  buy_paxg: paxgUrl, // The token itself (owner, 2026-12-28: "let's use paxg icon instead of current icon")
  // On Track multi-card set: goal check / expense benchmark / safety buffer status.
  add_monthly_contribution: calendarSyncUrl, // RWA below its target, no contribution (goldTopUpSuggestion)
  on_track_goal_check: goalUrl,
  on_track_expense_benchmark: coinsUrl,
  on_track_safety_buffer: shieldUrl,
};

function resolveCardIcon(card: SuggestionCardState): string | undefined {
  const protocolId = card.protocol_decision?.destination_protocol_id;
  if (protocolId) {
    const icon = PROTOCOL_ICONS[protocolId];
    if (!icon) {
      // Per rules: missing protocol icon is an implementation issue —
      // report it and render the visible protocol name without an
      // unapproved fallback icon.
      console.error(
        `[design-system] Missing approved protocol icon for "${protocolId}". ` +
          "Rendering protocol name without an icon (no fallback is approved for MVP)."
      );
    }
    return icon;
  }
  // A card about a position in a protocol, without selecting it (an LST exit card → Marinade for mSOL).
  if (card.iconProtocolId && PROTOCOL_ICONS[card.iconProtocolId]) return PROTOCOL_ICONS[card.iconProtocolId];
  // Otherwise the token's own logo (an allow-listed list logo: BNSOL, stSOL), shown round.
  if (card.iconUrl) return card.iconUrl;
  // Selected-protocol suggestions (e.g. Staking → Jito) show the chosen protocol's logo, resolved from the
  // approved protocol icon set by the selected protocol name. Falls through to the category icon when unmatched.
  if (card.protocolName) {
    const protocolIcon = PROTOCOL_ICONS[card.protocolName.toLowerCase()];
    if (protocolIcon) return protocolIcon;
  }
  return GENERIC_ICONS_BY_TYPE[card.type] ?? GENERIC_ICONS_BY_CATEGORY[card.category];
}

/* Protocol and token logos stand in a small round frame (owner, 2026-12-28: "add a little border"), so that logos of every shape
   read as one size. The plain line icons have none. */
const LOGOS: ReadonlySet<string> = new Set([...Object.values(PROTOCOL_ICONS), paxgUrl]);

const BADGE_TONES: Record<string, "info" | "warning" | "danger" | "success" | "neutral"> = {
  "Top Pick": "info",
  "Risk Reduction": "warning",
  Locked: "neutral",
};

interface Props {
  card: SuggestionCardState;
  /** Reports an external handoff click upward (toast only — no state change). */
  onExternalHandoff?: (card: SuggestionCardState) => void;
  /**
   * Non-external, non-locked "Review" click. Navigates to the suggestion's
   * on-dashboard detail area (read-only): no execution, no signature, no
   * completion, no Top Pick change.
   */
  onReview?: (card: SuggestionCardState) => void;
  /**
   * Review was pressed and what the review needs is being fetched. The button keeps its size
   * and place and shows a spinner; the review opens complete rather than filling in.
   */
  busy?: boolean;
  /** Why the button is spinning, when that is worth saying: shown on hover and on focus (owner, 2026-12-28), not on the card. */
  busyReason?: string;
  /**
   * Step 14Z — the current SOL staking comparison presentation. Rendered as a compact read-only
   * "Top protocol to review right now" summary on the SOL staking card only. Never changes the
   * suggestion title/action; never a leader when unavailable/stale.
   */
  stakingPresentation?: SolStakingSelectorPresentation;
}

/** The SOL idle-staking suggestion card (Demo uses category/type "staking"; connected uses "stake_idle_sol"/"staked_assets"). */
function isSolStakingCard(card: SuggestionCardState): boolean {
  return card.type === "stake_idle_sol" || card.category === "staked_assets";
}

export default function SuggestionCard({ card, onExternalHandoff, onReview, busy = false, busyReason, stakingPresentation }: Props) {
  const busyTipId = useId();
  const reasonOnHover = card.disabled_reason_on_hover === true && !!card.disabled_reason_text;
  const isLocked = card.status === "locked";
  // A below-minimum engine suggestion maps to status "disabled": render it the
  // same non-actionable way as a locked card (dimmed, disabled button, reason
  // text) so it never looks executable.
  const nonActionable = isLocked || card.status === "disabled";
  const isTopPick = card.is_top_pick === true;
  // Connected uses "eligible"; demo uses "eligible_for_demo_handoff" — both
  // are review-only external handoffs. Locked cards never reach here.
  const eligibility = card.protocol_decision?.eligibility_status;
  const isExternalHandoff =
    card.cta.action === "open_external_protocol" &&
    (eligibility === "eligible" || eligibility === "eligible_for_demo_handoff");
  const icon = resolveCardIcon(card);

  const className = [
    "suggestion-card",
    isTopPick && "suggestion-card--top-pick",
    nonActionable && "suggestion-card--locked",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article
      id={`suggestion-${card.id}`}
      className={className}
      tabIndex={-1}
      aria-label={card.title}
    >
      <div className="suggestion-card__badges">
        {isTopPick && <Badge label={card.badge} tone="info" />}
        {!isTopPick && card.badge && (
          <Badge label={card.badge} tone={BADGE_TONES[card.badge] ?? "neutral"} />
        )}
        {/* The category tag chip (Stable Yield "Excess/Safety Buffer Yield", DCA "Allocation/DCA") was
            removed by request; the card icon + title already convey the category. */}
        {card.demoLabel && <Badge label={card.demoLabel} tone="warning" />}
      </div>

      <div className="suggestion-card__header">
        {icon && (LOGOS.has(icon) || icon === card.iconUrl
          ? <img src={icon} alt="" width={24} height={24} aria-hidden="true" className="suggestion-card__logo" />
          : <img src={icon} alt="" width={20} height={20} aria-hidden="true" />)}
        <h3 className="suggestion-card__title">{card.title}</h3>
      </div>

      <p className="suggestion-card__description">{card.description}</p>
      {/* A card whose amounts are its asset rows (the consolidated DCA card) has no separate impact line. */}
      {card.impact_text && <p className="suggestion-card__impact">{card.impact_text}</p>}

      {/* A partially completed DCA: what is invested, what remains, and how far along (engine-owned figures). */}
      {card.progress && (
        <div className="suggestion-card__progress">
          <div className="suggestion-card__progress-figures">
            <span>{card.progress.completedText}</span>
            <span>{card.progress.remainingText}</span>
          </div>
          <div
            className="progress progress--animated"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={card.progress.percent}
            aria-label="Contribution progress"
            aria-valuetext={`${card.progress.completedText}, ${card.progress.remainingText}`}
          >
            {/* Grows in, slides to each new value, and a light sweeps across it once per change (2026-12-07). */}
            <div className="progress__fill" style={{ width: `${card.progress.percent}%`, ["--progress-to" as string]: `${card.progress.percent}%` }}>
              {card.progress.percent > 0 && <span key={card.progress.percent} className="progress__sheen" aria-hidden="true" />}
            </div>
          </div>
        </div>
      )}

      {/* Consolidated DCA: every eligible asset and its amount (engine-owned text). */}
      {card.allocationRows && card.allocationRows.length > 0 && (
        <ul className="suggestion-card__allocation" aria-label="Contribution by asset">
          {card.allocationRows.map((row) => (
            <li key={row.symbol} className={row.done ? "suggestion-card__allocation-row suggestion-card__allocation-row--done" : "suggestion-card__allocation-row"}>
              <span className="suggestion-card__allocation-asset">
                <img src={resolveTokenIcon(row.icon).url} alt="" width={24} height={24} aria-hidden="true" className="suggestion-card__logo" />
                <span>{row.symbol}</span>
              </span>
              <span className="suggestion-card__allocation-amount">{row.amountText}</span>
              {/* Partly done period: "Remaining", or a success-colour check + "Completed" (2026-12-07). No % on the card. */}
              {row.statusText ? (
                <span className={row.done ? "suggestion-card__allocation-status suggestion-card__allocation-status--done" : "suggestion-card__allocation-status"}>
                  {row.done && <ButtonIcon src={circleCheckUrl} size={16} />}
                  {row.statusText}
                </span>
              ) : (
                <span aria-hidden="true" />
              )}
            </li>
          ))}
        </ul>
      )}

      {/* The selected protocol is shown via the card icon (resolveCardIcon) and inside the review modal;
          the inline "Suggested protocol to review" text row was removed by request. */}

      {/* Step 14Z — compact "Top protocol to review right now" summary (SOL staking card only,
          available state only). Read-only; never changes the title/action or the CTA. */}
      {isSolStakingCard(card) && <SolStakingComparisonSummary presentation={stakingPresentation} />}

      {nonActionable && card.disabled_reason_text && !reasonOnHover && (
        <p className="suggestion-card__locked-reason">{card.disabled_reason_text}</p>
      )}

      {card.apyIncomeChip && (
        <p className="suggestion-card__apy-row">
          <span className="badge badge--success suggestion-card__apy-chip">
            <ButtonIcon src={trendingUpUrl} size={16} />
            {card.apyIncomeChip}
          </span>
        </p>
      )}

      {/* The completed DCA: the countdown to the next scheduled contribution, kept current by the component. */}
      {card.nextDcaAtMs != null && <DcaCountdown targetAtMs={card.nextDcaAtMs} />}

      {card.statusChip && (
        <p className="suggestion-card__apy-row">
          <span className="badge badge--success suggestion-card__apy-chip">
            <ButtonIcon src={shieldCheckUrl} size={16} />
            {card.statusChip}
          </span>
        </p>
      )}

      {nonActionable && reasonOnHover ? (
        // `aria-disabled`, not `disabled`: the button takes focus, so the reason is there for a keyboard and a tap too.
        <span className="swap-confirm__approve-wrap suggestion-card__cta-wrap">
          <button type="button" className="suggestion-card__cta suggestion-card__cta--off" aria-disabled="true" aria-describedby={busyTipId}>
            {card.cta.label}
          </button>
          <span className="swap-confirm__approve-tip swap-confirm__approve-tip--start" role="tooltip" id={busyTipId}>{card.disabled_reason_text}</span>
        </span>
      ) : nonActionable ? (
        <button type="button" className="suggestion-card__cta" disabled>
          {card.cta.label}
        </button>
      ) : isExternalHandoff && card.protocol_decision ? (
        <a
          className="suggestion-card__cta suggestion-card__cta--external"
          href={card.protocol_decision.destination_url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${card.protocol_decision.cta_label}. Opens external protocol in a new tab.`}
          onClick={() => onExternalHandoff?.(card)}
        >
          <span>{card.cta.label}</span>
          <ButtonIcon src={externalLinkUrl} />
        </a>
      ) : card.cta.label ? (
        // Informational cards (On Track) have an empty CTA label → no button.
        <span className="swap-confirm__approve-wrap suggestion-card__cta-wrap">
        <button
          type="button"
          className={busy ? "suggestion-card__cta cta-hold" : "suggestion-card__cta"}
          aria-label={card.accessibleCtaLabel ?? card.cta.label}
          // `aria-disabled`, not `disabled`: the button keeps focus, so a keyboard user is not
          // dropped to the top of the page while the review loads.
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          aria-describedby={busy && busyReason ? busyTipId : undefined}
          onClick={() => { if (!busy) onReview?.(card); }}
        >
          {busy ? (
            <>
              {/* The label stays, invisible, so the button is exactly the size it was. */}
              <span className="cta-hold__label">{card.cta.label}</span>
              <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
            </>
          ) : card.cta.label}
        </button>
        {busy && busyReason && <span className="swap-confirm__approve-tip swap-confirm__approve-tip--start" role="tooltip" id={busyTipId}>{busyReason}</span>}
        </span>
      ) : null}
    </article>
  );
}
