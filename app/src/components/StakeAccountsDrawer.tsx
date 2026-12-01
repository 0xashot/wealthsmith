/**
 * StakeAccountsDrawer — right-side drawer opened by clicking a native-stake row of the Portfolio's
 * Staked Assets table (Ashot, 2026-12-01). Three cards — Total, Value, APY — then EVERY stake behind the
 * row: its amount in bold over "~$446.31 • 2Qx9…emEK", and its status chip (Activating / Active /
 * Unstaking / Ready to withdraw) centred beside the two lines. A stake that is on its way somewhere says
 * when it should get there in a tooltip on its chip ("Active in ~16 hours") — not as a line of its own.
 *
 * The same drawer as the Trust → Vetting detail (its shell, header and close button are that drawer's
 * classes), so the two read as one pattern.
 *
 * READ-ONLY. It states what the wallet read found; it offers no action — Unstake and Withdraw stay in
 * the row's More menu. Closes on backdrop click, Escape, or the close button; focus lands on the close
 * button on open, and the host restores focus to the row that opened it.
 */
import { useEffect, useRef } from "react";
import AssetIdentity from "./AssetIdentity";
import ButtonIcon from "./ButtonIcon";
import { useScrollLock } from "./useScrollLock";
import { usd0 } from "./deployTable";
import { formatFeeUsd } from "./swapExecution/swapConfirmPresentation";
import { lamportsToUsd } from "../suggestions/lendExecution/lendFlow";
import { formatSolAmount } from "../suggestions/stakeExecution/stakeFlow";
import type { StakeAccountDetailRow, StakeAccountStatus } from "../suggestions/stakeExecution/stakeAccountsDetail";
import type { WalletPosition } from "../wallet/walletPosition";
import { resolveTokenIcon } from "../state/iconRegistry";
import {
  STAKE_LIST_APY_LABEL, STAKE_LIST_CLOSE_LABEL, STAKE_LIST_TITLE, STAKE_LIST_TOTAL_LABEL, STAKE_LIST_VALUE_LABEL,
  stakeAccountShort, stakeListStatusDetail, stakeListStatusLabel,
} from "../state/approvedCopy";
import fallbackTokenUrl from "../../../assets/icons/fallback/fallback-token.svg";
import closeUrl from "../../../assets/icons/ui/close.svg";

/**
 * Chip tone per status. Amber is "waiting on the network" — the same amber as the row's "Unstaking"
 * chip; green is earning; blue is something the user can now do. Never the only signal: the chip says
 * the status in words.
 */
const TONE: Record<StakeAccountStatus, "warning" | "success" | "info" | "neutral"> = {
  activating: "warning", unstaking: "warning", active: "success", ready: "info", inactive: "neutral", unknown: "neutral",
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
  onClose: () => void;
}

export default function StakeAccountsDrawer({ position, stakes, endsIn, within, onClose }: Props) {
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
            <dd className="stake-drawer__card-value">{formatSolAmount(totalLamports) ?? "—"} {position.symbol}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_VALUE_LABEL}</dt>
            <dd className="stake-drawer__card-value">{typeof position.valueUsd === "number" ? usd0(position.valueUsd) : "—"}</dd>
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
              const usd = formatFeeUsd(lamportsToUsd(s.lamports, solPriceUsd));
              return (
                <li key={s.address} className="stake-drawer__stake">
                  <div className="stake-drawer__text">
                    <span className="stake-drawer__amount">{formatSolAmount(s.lamports) ?? "—"} {position.symbol}</span>
                    {/* Its value, then enough of the stake account's address to tell two apart. */}
                    <span className="stake-drawer__sub">
                      {usd && <span>{usd}</span>}
                      {usd && <span className="stake-drawer__dot" aria-hidden="true">•</span>}
                      <span title={s.address}>{stakeAccountShort(s.address)}</span>
                    </span>
                  </div>
                  {/* The chip, centred beside the two lines. A stake on its way says WHEN in a tooltip on the
                      chip (hover or keyboard focus) — "Active in ~16 hours" — never as a line of its own. */}
                  {label && (detail ? (
                    <span className={`badge badge--${TONE[s.status]} stake-drawer__status stake-drawer__status--timed`} tabIndex={0} data-tooltip={detail} aria-label={`${label}. ${detail}`}>{label}</span>
                  ) : (
                    <span className={`badge badge--${TONE[s.status]} stake-drawer__status`}>{label}</span>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
