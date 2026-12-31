/**
 * TokenCheck — the long-tail token check on a Liquid Assets row (Long Tail hackathon, Superteam × CoinGecko).
 *
 *   TokenCheckChip    one word on the row — Use caution / High risk / Can't sell / No market data. Nothing for
 *                     "No red flags" (Ashot, 2026-12-02): only what is worth a look gets a chip. The chip is a label,
 *                     not a button — the WHOLE ROW opens the drawer, as a Staked Assets row opens its stake list.
 *   TokenCheckDrawer  the verdict, one sentence on what it means, then every fact our server read as a label | value
 *                     row with a short note where it matters, the reasons for the verdict first. A footer that stays
 *                     at the bottom: when it was checked and "Data by Jupiter and DexScreener" on the left; the right side is
 *                     kept for the Sell / Burn button (planned).
 *
 * The same drawer shell as the stake list and the Trust → Vetting detail. Closes on backdrop click, Escape or the
 * close button; focus lands on the close button, and the host returns it to the row.
 *
 * REMOVABLE: this file, its CSS and suggestions/tokenCheck/ are the whole feature on the app side.
 */
import { Fragment, useEffect, useRef } from "react";
import { TrendIcon } from "./TrendBadge";
import AssetIdentity from "./AssetIdentity";
import ButtonIcon from "./ButtonIcon";
import { useScrollLock } from "./useScrollLock";
import type { TokenCheckFacts, TokenCheckVerdict } from "../suggestions/tokenCheck/tokenCheckContracts";
import { assessTokenCheck, type TokenCheckFactLine, type TokenCheckFactTone, type TokenCheckKind } from "../suggestions/tokenCheck/tokenCheckRules";
import { TOKEN_CHECK_NO_ANSWER_SUMMARY, TOKEN_CHECK_RETRY_LABEL,
  TOKEN_CHECK_ATTRIBUTION_JOIN, TOKEN_CHECK_ATTRIBUTION_LEAD, TOKEN_CHECK_FACTS_LABEL, TOKEN_CHECK_SOURCES, TOKEN_CHECK_SOL_NAME, TOKEN_CHECK_TITLE, TOKEN_CHECK_VERDICT_LABEL,
  TOKEN_CHECK_VERDICT_SUMMARY,
} from "../suggestions/tokenCheck/tokenCheckCopy";
import { VERIFIED_TOKEN_LABEL } from "../state/approvedCopy";
import closeUrl from "../../../assets/icons/ui/close.svg";
import triangleAlertUrl from "../../../assets/icons/ui/triangle-alert.svg";
import "./tokenCheck.css";

/**
 * The facts are judged as of when they were READ — a token's age is its age then. Live reads are at most a few
 * minutes old; Demo Mode's recorded facts keep the verdicts they had when recorded, however long ago that was.
 */
const judgedAt = (facts: TokenCheckFacts | undefined): number => {
  const t = facts ? Date.parse(facts.observedAt) : NaN;
  return Number.isFinite(t) ? t : Date.now();
};

/** Verdict → chip colour. Never the only signal: the chip says it in words. */
const VERDICT_TONE: Record<TokenCheckVerdict, "danger" | "warning" | "success" | "neutral"> = {
  cant_sell: "danger", high_risk: "danger", caution: "warning", no_red_flags: "success", no_data: "neutral",
};

/** The verdicts whose sentence is on the chip's hover and not under it (owner, 2026-12-31: "let's remove 'We found no way to sell this
 *  token right now.' and show it on chip hover"; then "same with D7, 'We found no market for this token, so there is nothing to check
 *  it against.' goes in tooltip"). */
const isHoverVerdict = (v: TokenCheckVerdict): v is "cant_sell" | "no_data" => v === "cant_sell" || v === "no_data";

/** The row's verdict, for its chip and its accessible name. */
export function tokenCheckVerdict(facts: TokenCheckFacts | undefined, kind: TokenCheckKind = "token"): TokenCheckVerdict {
  return assessTokenCheck(facts, judgedAt(facts), kind).verdict;
}

/** What a screen reader hears for the row: "Token check for CAT: High risk. Opens details". */
export function tokenCheckRowName(symbol: string, facts: TokenCheckFacts | undefined, kind: TokenCheckKind = "token"): string {
  // No facts: the check gave no answer for this token — say nothing about its market (never "No market data").
  if (!facts) return `${TOKEN_CHECK_TITLE} for ${symbol}. Opens details`;
  return `${TOKEN_CHECK_TITLE} for ${symbol}: ${TOKEN_CHECK_VERDICT_LABEL[tokenCheckVerdict(facts, kind)]}. Opens details`;
}

/** SOL and stablecoins never get a chip (Ashot, 2026-12-02) — their rows still open the drawer. PAXG ("gold") never has
 *  "Use caution"; its serious verdicts do show (2026-12-28). */
export function TokenCheckChip({ facts, kind = "token" }: { facts: TokenCheckFacts | undefined; kind?: TokenCheckKind }) {
  if (kind === "sol" || kind === "stable") return null;
  const verdict = tokenCheckVerdict(facts, kind);
  if (verdict === "no_red_flags") return null;
  const chip = (
    <span className={`badge badge--${VERDICT_TONE[verdict]} token-check__chip`} aria-hidden="true">
      {/* The warning triangle on the red chips — High risk and Can't sell (Ashot, 2026-12-02). In the chip's colour. */}
      {VERDICT_TONE[verdict] === "danger" && <ButtonIcon src={triangleAlertUrl} size={14} />}
      {TOKEN_CHECK_VERDICT_LABEL[verdict]}
    </span>
  );
  // "Can't sell" and "No market data": the sentence shows on the chip's hover, here and in the drawer (owner, 2026-12-31).
  if (!isHoverVerdict(verdict)) return chip;
  return (
    <span className="swap-confirm__approve-wrap token-check__tip-wrap">
      {chip}
      <span className="swap-confirm__approve-tip token-check__tip token-check__tip--row" role="tooltip">{TOKEN_CHECK_VERDICT_SUMMARY[verdict]}</span>
    </span>
  );
}

interface DrawerProps {
  symbol: string;
  /** Our own name for the token, as the rest of the app shows it ("Tether USD", "Solana"). "Unknown token" is ignored. */
  name?: string;
  iconUrl: string;
  iconFallbackUrl: string;
  /** Undefined: our server had nothing for this token. */
  facts: TokenCheckFacts | undefined;
  /** WealthSmith counts this token (our approved list or Jupiter's verified one): a green "Verified token" chip — not beside a red verdict. */
  verified?: boolean;
  /** No answer came for this token: the drawer says so, and nothing about its market. */
  unanswered?: boolean;
  /** Try Again, shown with `unanswered`: asks our server once more. A spinner in the button while that is on its way. */
  onRetry?: () => void;
  retrying?: boolean;
  /** Which kind of row opened it: SOL and stablecoins are judged without cautions. */
  kind?: TokenCheckKind;
  /** A token we do not count: Sell or Burn, bottom-right in the footer (Ashot, 2026-12-02). */
  action?: { label: string; onClick: () => void };
  onClose: () => void;
}

const FACT_TONE_LABEL: Record<TokenCheckFactTone, string> = { risk: "Risk", caution: "Caution", info: "Note", ok: "OK", unknown: "Unknown" };

export function TokenCheckDrawer({ symbol, name, iconUrl, iconFallbackUrl, facts, kind = "token", verified, unanswered, onRetry, retrying, action, onClose }: DrawerProps) {
  useScrollLock();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const { verdict, facts: read } = assessTokenCheck(facts, judgedAt(facts), kind);
  // No answer: no fact lines at all (Ashot, 2026-12-29) — the sentence and Try Again say it.
  const lines: TokenCheckFactLine[] = unanswered && !facts ? [] : read;
  // The name under the ticker, as everywhere else in the app (Ashot, 2026-12-02): our own name first; the source's only
  // when we have none (it calls USDT "USDT" and SOL "Wrapped SOL", so it is never preferred).
  const ours = name && name !== "Unknown token" ? name : undefined;
  const subName = ours ?? (kind === "sol" ? TOKEN_CHECK_SOL_NAME : facts?.name ?? undefined);
  const sub = subName && subName !== symbol ? subName : undefined;
  // Never green beside red (owner, 2026-12-28, D5 and D6): with "High risk" or "Can't sell" the "Verified token" chip is not shown.
  const showVerified = verified === true && VERDICT_TONE[verdict] !== "danger";
  // No answer for this token: nothing is said about its market — no verdict chip, least of all "No market data".
  const chip = !(unanswered && !facts) && verdict !== "no_red_flags";
  // "Can't sell" and "No market data" have no sentence under the chip: it shows on the chip's hover (isHoverVerdict).
  const hoverSummary = chip && isHoverVerdict(verdict) ? TOKEN_CHECK_VERDICT_SUMMARY[verdict] : null;
  const summary = unanswered && !facts ? TOKEN_CHECK_NO_ANSWER_SUMMARY : verdict === "no_red_flags" || isHoverVerdict(verdict) ? null : TOKEN_CHECK_VERDICT_SUMMARY[verdict];

  return (
    <div
      className="vetting-drawer__backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${TOKEN_CHECK_TITLE}: ${symbol}`}
        className="vetting-drawer"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <header className="vetting-drawer__header">
          <AssetIdentity iconUrl={iconUrl} iconFallbackUrl={iconFallbackUrl} label={symbol} {...(sub ? { sub } : {})} />
          <button ref={closeRef} type="button" className="vetting-drawer__close" aria-label="Close token check" onClick={onClose}>
            <ButtonIcon src={closeUrl} />
          </button>
        </header>

        {(chip || showVerified || summary) && (
          <section className="token-check__verdict" aria-label={TOKEN_CHECK_TITLE}>
            {/* Chips at the table chips' size (Ashot, 2026-12-02): the verdict — none for "No red flags" — and
                "Verified token" when WealthSmith counts the token. No sentence for "No red flags" either. */}
            <span className="token-check__chips">
              {chip && (
                <span className={hoverSummary ? "swap-confirm__approve-wrap token-check__tip-wrap" : undefined}>
                  <span className={`badge badge--${VERDICT_TONE[verdict]} token-check__chip`} {...(hoverSummary ? { tabIndex: 0, "aria-describedby": "token-check-verdict-tip" } : {})}>
                    {VERDICT_TONE[verdict] === "danger" && <ButtonIcon src={triangleAlertUrl} size={14} />}
                    {TOKEN_CHECK_VERDICT_LABEL[verdict]}
                  </span>
                  {hoverSummary && <span className="swap-confirm__approve-tip swap-confirm__approve-tip--start token-check__tip" role="tooltip" id="token-check-verdict-tip">{hoverSummary}</span>}
                </span>
              )}
              {showVerified && <span className="badge badge--success token-check__chip">{VERIFIED_TOKEN_LABEL}</span>}
            </span>
            {summary && <p className="vetting-drawer__text">{summary}</p>}
            {unanswered && !facts && onRetry && (
              // While the answer is on its way the button holds its place and size and shows the app's spinner over its
              // label (Ashot, 2026-12-29: "when try again is clicked we should show a loading state"). It cannot be pressed twice.
              <button type="button" className={`goal-btn goal-btn--secondary token-check__retry${retrying ? " cta-hold" : ""}`} aria-busy={retrying || undefined} aria-disabled={retrying || undefined} onClick={() => { if (!retrying) onRetry(); }}>
                {retrying ? (
                  <>
                    <span className="cta-hold__label">{TOKEN_CHECK_RETRY_LABEL}</span>
                    <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  </>
                ) : TOKEN_CHECK_RETRY_LABEL}
              </button>
            )}
          </section>
        )}

        {lines.length > 0 && <section className="vetting-drawer__section" aria-label={TOKEN_CHECK_FACTS_LABEL}>
          <ul className="token-check__facts">
            {lines.map((l) => (
              <li key={l.key} className={`token-check__fact token-check__fact--${l.tone}`}>
                <span className="token-check__marker" aria-hidden="true" />
                <span className="token-check__fact-label">
                  <span className="sr-only">{FACT_TONE_LABEL[l.tone]}: </span>
                  {l.label}
                </span>
                {l.trades ? (
                  <span className="token-check__fact-value token-check__trades" aria-label={l.value}>
                    <span className="trend trend--up"><TrendIcon dir="up" />{l.trades.buys}</span>
                    <span className="trend trend--down"><TrendIcon dir="down" />{l.trades.sells}</span>
                  </span>
                ) : (
                  <span className="token-check__fact-value">{l.value}</span>
                )}
                {l.note && <span className="token-check__fact-note">{l.note}</span>}
              </li>
            ))}
          </ul>
        </section>}

        {/* Stays at the bottom of the drawer (Melio / Quicken / Airwallex pattern, Mobbin 2026-12-02): where the facts come
            from on the left — no "Checked just now" line (Ashot, 2026-12-07); Sell / Burn on the right for left-out tokens. */}
        <footer className="token-check__footer">
          <span className="token-check__source">
            <span>
            {TOKEN_CHECK_ATTRIBUTION_LEAD}{" "}
            {TOKEN_CHECK_SOURCES.map((s, i) => (
              <Fragment key={s.label}>
                {i > 0 && ` ${TOKEN_CHECK_ATTRIBUTION_JOIN} `}
                <a className="token-check__attribution" href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>
              </Fragment>
            ))}
            </span>
          </span>
          {action && (
            <button type="button" className="review-modal__primary-action token-check__action" onClick={action.onClick}>
              <span>{action.label}</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
