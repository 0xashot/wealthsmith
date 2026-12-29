/**
 * StakeAccountsDrawer — right-side drawer opened by clicking a native-stake row of the Portfolio's
 * Staked Assets table (Ashot, 2026-12-01). Three cards — Total, Value, APY — then EVERY stake behind the
 * row: its amount in bold over "~$446.31 • 2Qx9…emEK", and its status chip (Activating / Active /
 * Unstaking / Ready to withdraw) centred beside the two lines. A stake that is on its way somewhere says
 * how long is left on its chip, short: "Activating ~14h" (no tooltip since 2026-12-02).
 *
 * The same drawer as the Trust → Vetting detail (its shell, header and close button are that drawer's
 * classes), so the two read as one pattern.
 *
 * EACH STAKE'S ADDRESS links to that stake account on Solscan, in a new tab (2026-12-02).
 *
 * EACH STAKE HAS THE ROW'S MORE BUTTON (Ashot, 2026-12-01), to the right of its chip: what can be done
 * with THAT stake — Unstake, or Withdraw. A stake with nothing to do right now (unstaking) has it
 * disabled, as on the row; stake with a validator the app cannot act on has none. The drawer itself
 * decides and does nothing: the host says what each stake offers, and an item opens the same review as
 * the row's (the host closes the drawer for it and reopens it afterwards).
 *
 * Closes on backdrop click, Escape, or the close button; focus lands on the close button on open, and
 * the host restores focus to the row that opened it.
 */
import { useEffect, useRef } from "react";
import AssetIdentity from "./AssetIdentity";
import ButtonIcon from "./ButtonIcon";
import RowActionsMenu from "./RowActionsMenu";
import { useScrollLock } from "./useScrollLock";
import { usdValue } from "./deployTable";
import { formatFeeUsd } from "./swapExecution/swapConfirmPresentation";
import { lamportsToUsd } from "../suggestions/lendExecution/lendFlow";
import { formatSolAmount } from "../suggestions/stakeExecution/stakeFlow";
import type { StakeAccountDetailRow, StakeAccountStatus } from "../suggestions/stakeExecution/stakeAccountsDetail";
import type { WalletPosition } from "../wallet/walletPosition";
import { resolveTokenIcon } from "../state/iconRegistry";
import {
  STAKE_LIST_APY_LABEL, STAKE_LIST_CLOSE_LABEL, STAKE_LIST_TITLE, STAKE_LIST_TOTAL_LABEL, STAKE_LIST_VALUE_LABEL,
  stakeAccountShort, stakeAccountSolscanLabel, stakeListMoreLabel, stakeListStatusDetail, stakeListStatusLabel, stakeShortDuration,
} from "../state/approvedCopy";

/** A stake account's public page on Solscan. The address was checked as base58 by `stakeAccountsDetail`. */
export function solscanAccountUrl(address: string): string {
  return `https://solscan.io/account/${encodeURIComponent(address)}`;
}

/**
 * The Total card: WHOLE SOL — "42" (Ashot, 2026-12-01). Cut, never rounded up, so it is never more than
 * is really there; each stake below keeps its exact amount. Under 1 SOL the exact amount is kept, so the
 * card never reads "0".
 */
function wholeSolAmount(lamports: string): string | null {
  if (!/^[0-9]+$/.test(lamports)) return null;
  const whole = BigInt(lamports) / 1_000_000_000n;
  return whole > 0n ? whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") : formatSolAmount(lamports);
}
import fallbackTokenUrl from "../../../assets/icons/fallback/fallback-token.svg";
import closeUrl from "../../../assets/icons/ui/close.svg";

/**
 * Chip tone per status. Grey is "waiting on the network" (Ashot, 2026-12-02: amber read as an error) — the same grey
 * as the row's "Unstaking" / "Activating" chip; green is earning; blue is something the user can now do. Never the only
 * signal: the chip says the status in words.
 */
const TONE: Record<StakeAccountStatus, "grey" | "success" | "info" | "neutral"> = {
  activating: "grey", unstaking: "grey", active: "success", ready: "info", inactive: "neutral", unknown: "neutral",
};

interface Props {
  /** The staked row that was opened. */
  position: WalletPosition;
  /** Its stakes, already in display order (`stakeAccountsDetail`). */
  stakes: readonly StakeAccountDetailRow[];
  /** Time left in the current epoch ("~14 hours"), or null when it is not known. */
  endsIn: string | null;
  /** One epoch's length ("~1 day") — used when the time left is not known; null when neither is. */
  within: string | null;
  /**
   * What ONE stake's More button offers, by its address: the items (each opens a review — nothing acts by
   * itself), an empty list when nothing can be done with it right now (the button is shown disabled), or
   * null for no button. Left out, no stake has a More button.
   */
  stakeActions?: (stake: StakeAccountDetailRow) => Array<{ label: string; accessibleName: string; onClick: () => void }> | null;
  onClose: () => void;
}

export default function StakeAccountsDrawer({ position, stakes, endsIn, within, stakeActions, onClose }: Props) {
  useScrollLock();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const iconUrl = position.icon ? resolveTokenIcon(position.icon).url : fallbackTokenUrl;
  const solPriceUsd = typeof position.priceUsd === "number" && position.priceUsd > 0 ? position.priceUsd : null;
  const totalLamports = stakes.reduce((sum, s) => sum + BigInt(s.lamports), 0n).toString();
  const name = `${position.symbol}${position.protocol ? ` ${position.protocol}` : ""}`;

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
        aria-label={`${name} stakes`}
        className="vetting-drawer"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <header className="vetting-drawer__header">
          <AssetIdentity iconUrl={iconUrl} label={position.symbol} {...(position.protocol ? { sub: position.protocol } : {})} />
          <button ref={closeRef} type="button" className="vetting-drawer__close" aria-label={STAKE_LIST_CLOSE_LABEL} onClick={onClose}>
            <ButtonIcon src={closeUrl} />
          </button>
        </header>

        {/* The row's own figures as three cards, so the list below can be checked against them. */}
        <dl className="stake-drawer__cards">
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_TOTAL_LABEL}</dt>
            <dd className="stake-drawer__card-value">{wholeSolAmount(totalLamports) ?? "—"} {position.symbol}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_VALUE_LABEL}</dt>
            <dd className="stake-drawer__card-value">{typeof position.valueUsd === "number" ? usdValue(position.valueUsd) : "—"}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_APY_LABEL}</dt>
            <dd className="stake-drawer__card-value">{typeof position.apy === "number" ? `${position.apy.toFixed(2)}%` : "—"}</dd>
          </div>
        </dl>

        {/* No heading: the list is the drawer. It keeps its name for assistive technology. */}
        <section className="vetting-drawer__section" aria-label={STAKE_LIST_TITLE}>
          <ul className="vetting-drawer__dims stake-drawer__list">
            {stakes.map((s) => {
              const label = stakeListStatusLabel(s.status);
              const detail = stakeListStatusDetail(s.status, endsIn, within);
              // The same short time as the row's chip: "~14h", or "up to ~1d" when only the epoch's length is known.
              const chipTime = s.status === "activating" || s.status === "unstaking" ? stakeShortDuration(endsIn ?? (within ? `up to ${within}` : null)) : null;
              const usd = formatFeeUsd(lamportsToUsd(s.lamports, solPriceUsd));
              const actions = stakeActions?.(s) ?? null;
              return (
                <li key={s.address} className="stake-drawer__stake">
                  <div className="stake-drawer__text">
                    <span className="stake-drawer__amount">{formatSolAmount(s.lamports) ?? "—"} {position.symbol}</span>
                    {/* Its value, then enough of the stake account's address to tell two apart. */}
                    <span className="stake-drawer__sub">
                      {usd && <span>{usd}</span>}
                      {/* A middle dot, not a bullet (Ashot, 2026-12-02, after Jupiter's stake list): small, but bold enough to see. */}
                      {usd && <span className="stake-drawer__dot" aria-hidden="true">·</span>}
                      {/* The address opens that stake account on Solscan, in a new tab (Ashot, 2026-12-02): a read-only
                          public page — the one place to check a stake's activation and history independently. */}
                      <a
                        className="stake-drawer__address"
                        href={solscanAccountUrl(s.address)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={s.address}
                        aria-label={stakeAccountSolscanLabel(s.address)}
                      >
                        {stakeAccountShort(s.address)}
                      </a>
                    </span>
                  </div>
                  {/* The chip, centred beside the two lines. A stake on its way says how long is left ON the chip,
                      short — "Activating ~14h" — and nowhere else: no tooltip (Ashot, 2026-12-02). Screen readers
                      hear the whole sentence: "Activating. Active in ~14 hours". */}
                  <span className="stake-drawer__side">
                    {label && (
                      <span className={`badge badge--${TONE[s.status]} stake-drawer__status`} {...(detail ? { "aria-label": `${label}. ${detail}` } : {})}>
                        {chipTime ? `${label} ${chipTime}` : label}
                      </span>
                    )}
                    {/* The row's More button, for this one stake. Disabled when it offers nothing right now. */}
                    {actions && (
                      <RowActionsMenu
                        label={stakeListMoreLabel(formatSolAmount(s.lamports) ?? "", position.symbol, s.address)}
                        items={actions.map((a) => ({ kind: "button" as const, label: a.label, accessibleName: a.accessibleName, onClick: a.onClick }))}
                        disabled={actions.length === 0}
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
