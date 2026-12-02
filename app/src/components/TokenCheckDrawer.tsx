/**
 * TokenCheck — the long-tail token check on a Liquid Assets row (Long Tail hackathon, Superteam × CoinGecko).
 *
 *   TokenCheckChip    one word on the row — Use caution / High risk / Can't sell / No market data. Nothing for
 *                     "No red flags" (Ashot, 2026-12-02): only what is worth a look gets a chip. The chip is a label,
 *                     not a button — the WHOLE ROW opens the drawer, as a Staked Assets row opens its stake list.
 *   TokenCheckDrawer  the verdict, one sentence on what it means, then every fact CoinGecko gave as a label | value
 *                     row with a short note where it matters, the reasons for the verdict first. A footer that stays
 *                     at the bottom: when it was checked and "Data by CoinGecko API" on the left; the right side is
 *                     kept for the Sell / Burn button (planned).
 *
 * The same drawer shell as the stake list and the Trust → Vetting detail. Closes on backdrop click, Escape or the
 * close button; focus lands on the close button, and the host returns it to the row.
 *
 * REMOVABLE: this file, its CSS and suggestions/tokenCheck/ are the whole feature on the app side.
 */
import { useEffect, useRef } from "react";
import AssetIdentity from "./AssetIdentity";
import ButtonIcon from "./ButtonIcon";
import { useScrollLock } from "./useScrollLock";
import type { TokenCheckFacts, TokenCheckVerdict } from "../suggestions/tokenCheck/tokenCheckContracts";
import { assessTokenCheck, type TokenCheckFactTone, type TokenCheckKind } from "../suggestions/tokenCheck/tokenCheckRules";
import {
  TOKEN_CHECK_ATTRIBUTION, TOKEN_CHECK_ATTRIBUTION_URL, TOKEN_CHECK_SOL_NAME, TOKEN_CHECK_TITLE, TOKEN_CHECK_VERDICT_LABEL,
  TOKEN_CHECK_VERDICT_SUMMARY,
  tokenCheckReadAt,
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

/** The row's verdict, for its chip and its accessible name. */
export function tokenCheckVerdict(facts: TokenCheckFacts | undefined, kind: TokenCheckKind = "token"): TokenCheckVerdict {
  return assessTokenCheck(facts, judgedAt(facts), kind).verdict;
}

/** What a screen reader hears for the row: "Token check for CAT: High risk. Opens details". */
export function tokenCheckRowName(symbol: string, facts: TokenCheckFacts | undefined, kind: TokenCheckKind = "token"): string {
  return `${TOKEN_CHECK_TITLE} for ${symbol}: ${TOKEN_CHECK_VERDICT_LABEL[tokenCheckVerdict(facts, kind)]}. Opens details`;
}

/** SOL and stablecoins never get a chip (Ashot, 2026-12-02) — their rows still open the drawer. */
export function TokenCheckChip({ facts, kind = "token" }: { facts: TokenCheckFacts | undefined; kind?: TokenCheckKind }) {
  if (kind !== "token") return null;
  const verdict = tokenCheckVerdict(facts, kind);
  if (verdict === "no_red_flags") return null;
  return (
    <span className={`badge badge--${VERDICT_TONE[verdict]} token-check__chip`} aria-hidden="true">
      {/* The warning triangle on the red chips — High risk and Can't sell (Ashot, 2026-12-02). In the chip's colour. */}
      {VERDICT_TONE[verdict] === "danger" && <ButtonIcon src={triangleAlertUrl} size={14} />}
      {TOKEN_CHECK_VERDICT_LABEL[verdict]}
    </span>
  );
}

interface DrawerProps {
  symbol: string;
  /** Our own name for the token, as the rest of the app shows it ("Tether USD", "Solana"). "Unknown token" is ignored. */
  name?: string;
  iconUrl: string;
  iconFallbackUrl: string;
  /** Undefined: CoinGecko had nothing for this token. */
  facts: TokenCheckFacts | undefined;
  /** WealthSmith counts this token (our approved list or Jupiter's verified one): a green "Verified token" chip. */
  verified?: boolean;
  /** Which kind of row opened it: SOL and stablecoins are judged without cautions. */
  kind?: TokenCheckKind;
  /** Demo Mode: the facts were recorded earlier — no "checked … ago" line (Ashot, 2026-12-02). */
  recorded?: boolean;
  /** A token we do not count: Sell or Burn, bottom-right in the footer (Ashot, 2026-12-02). */
  action?: { label: string; onClick: () => void };
  onClose: () => void;
}

const FACT_TONE_LABEL: Record<TokenCheckFactTone, string> = { risk: "Risk", caution: "Caution", info: "Note", ok: "OK", unknown: "Unknown" };

export function TokenCheckDrawer({ symbol, name, iconUrl, iconFallbackUrl, facts, kind = "token", recorded, verified, action, onClose }: DrawerProps) {
  useScrollLock();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const { verdict, facts: lines } = assessTokenCheck(facts, judgedAt(facts), kind);
  const observed = facts ? Date.parse(facts.observedAt) : NaN;
  const readAt = !Number.isFinite(observed) || recorded ? null : tokenCheckReadAt(Math.max(0, (Date.now() - observed) / 60_000));
  // The name under the ticker, as everywhere else in the app (Ashot, 2026-12-02): our own name first; CoinGecko's only
  // when we have none (it calls USDT "USDT" and SOL "Wrapped SOL", so it is never preferred).
  const ours = name && name !== "Unknown token" ? name : undefined;
  const subName = ours ?? (kind === "sol" ? TOKEN_CHECK_SOL_NAME : facts?.name ?? undefined);
  const sub = subName && subName !== symbol ? subName : undefined;
  const summary = verdict === "no_red_flags" ? null : TOKEN_CHECK_VERDICT_SUMMARY[verdict];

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

        {(verdict !== "no_red_flags" || verified) && (
          <section className="token-check__verdict" aria-label={TOKEN_CHECK_TITLE}>
            {/* Chips at the table chips' size (Ashot, 2026-12-02): the verdict — none for "No red flags" — and
                "Verified token" when WealthSmith counts the token. No sentence for "No red flags" either. */}
            <span className="token-check__chips">
              {verdict !== "no_red_flags" && (
                <span className={`badge badge--${VERDICT_TONE[verdict]} token-check__chip`}>
                  {VERDICT_TONE[verdict] === "danger" && <ButtonIcon src={triangleAlertUrl} size={14} />}
                  {TOKEN_CHECK_VERDICT_LABEL[verdict]}
                </span>
              )}
              {verified && <span className="badge badge--success token-check__chip">{VERIFIED_TOKEN_LABEL}</span>}
            </span>
            {summary && <p className="vetting-drawer__text">{summary}</p>}
          </section>
        )}

        <section className="vetting-drawer__section" aria-label="What CoinGecko shows">
          <ul className="token-check__facts">
            {lines.map((l) => (
              <li key={l.key} className={`token-check__fact token-check__fact--${l.tone}`}>
                <span className="token-check__marker" aria-hidden="true" />
                <span className="token-check__fact-label">
                  <span className="sr-only">{FACT_TONE_LABEL[l.tone]}: </span>
                  {l.label}
                </span>
                <span className="token-check__fact-value">{l.value}</span>
                {l.note && <span className="token-check__fact-note">{l.note}</span>}
              </li>
            ))}
          </ul>
        </section>

        {/* Stays at the bottom of the drawer (Melio / Quicken / Airwallex pattern, Mobbin 2026-12-02): when and where
            the facts come from on the left; the right side is where Sell / Burn will go for left-out tokens. */}
        <footer className="token-check__footer">
          <span className="token-check__source">
            {readAt && <span>{readAt}</span>}
            <a className="token-check__attribution" href={TOKEN_CHECK_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer">
              {TOKEN_CHECK_ATTRIBUTION}
            </a>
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
