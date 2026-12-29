/**
 * LstHoldingDrawer — the right-side drawer a liquid staking token row opens on the Portfolio's Staked Assets table
 * (JitoSOL, mSOL, bSOL, JupSOL and every Sanctum-list token). Ashot, 2026-12-14: "make rows clickable as we have for SOL
 * Jupiter … keep it the same as for SOL on Jupiter. so there will be one row of staked asset".
 *
 * StakeAccountsDrawer's shell, header, three cards (Total, Value, APY) and list row — so the two read as one pattern —
 * with ONE row: the wallet's holding of the token, its value and the token's address (Solscan, new tab), and the row's
 * More button (Add / Convert to SOL; a greyed Add says why). No status chip: a token holding has no stake status.
 *
 * The drawer decides and does nothing: the host says what the More button offers; an item opens the same amount
 * screen as the row's (the host closes the drawer for it and reopens it afterwards). Closes on backdrop click, Escape
 * or the close button; focus lands on the close button on open, and the host restores focus to the row.
 */
import { useEffect, useRef } from "react";
import type { WalletPosition } from "../../wallet/walletPosition";
import { formatLstAmount, type LstRow } from "../../suggestions/swapExecution/lstSwapEntry";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { usdValue } from "../deployTable";
import { useScrollLock } from "../useScrollLock";
import AssetIdentity from "../AssetIdentity";
import ButtonIcon from "../ButtonIcon";
import RowActionsMenu, { type RowMenuItem } from "../RowActionsMenu";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import {
  STAKE_LIST_APY_LABEL, STAKE_LIST_CLOSE_LABEL, STAKE_LIST_TOTAL_LABEL, STAKE_LIST_VALUE_LABEL,
  lstHoldingDialogLabel, lstHoldingMoreLabel, lstHoldingSolscanLabel, stakeAccountShort,
} from "../../state/approvedCopy";

const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A token's public page on Solscan. */
export const solscanTokenUrl = (mint: string): string => `https://solscan.io/token/${encodeURIComponent(mint)}`;

interface Props {
  position: WalletPosition;
  token: LstRow;
  /** What the holding's More button offers — the row's own items. */
  actions: RowMenuItem[];
  onClose: () => void;
}

export default function LstHoldingDrawer({ position, token, actions, onClose }: Props) {
  useScrollLock();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const iconUrl = position.icon ? resolveTokenIcon(position.icon).url : position.logoUrl ?? fallbackTokenUrl;
  const sub = position.protocol ?? (position.source === "sanctum" ? position.name : undefined);
  const amount = formatLstAmount(token.balanceRaw);
  // The Total card reads like the table ("4.2 hSOL"): no trailing zeros. The row below keeps 4 decimals, as the stake list does.
  const total = amount.replace(/\.?0+$/, "");
  const valueUsd = typeof position.valueUsd === "number" ? position.valueUsd : null;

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
        aria-label={lstHoldingDialogLabel(token.symbol)}
        className="vetting-drawer"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <header className="vetting-drawer__header">
          <AssetIdentity
            iconUrl={iconUrl}
            {...(!position.icon && position.logoUrl ? { iconFallbackUrl: fallbackTokenUrl } : {})}
            label={token.symbol}
            {...(sub ? { sub } : {})}
          />
          <button ref={closeRef} type="button" className="vetting-drawer__close" aria-label={STAKE_LIST_CLOSE_LABEL} onClick={onClose}>
            <ButtonIcon src={closeUrl} />
          </button>
        </header>

        <dl className="stake-drawer__cards">
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_TOTAL_LABEL}</dt>
            <dd className="stake-drawer__card-value">{total} {token.symbol}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_VALUE_LABEL}</dt>
            <dd className="stake-drawer__card-value">{valueUsd != null ? usdValue(valueUsd) : "—"}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_APY_LABEL}</dt>
            <dd className="stake-drawer__card-value">{typeof position.apy === "number" ? `${position.apy.toFixed(2)}%` : "—"}</dd>
          </div>
        </dl>

        <section className="vetting-drawer__section" aria-label={lstHoldingDialogLabel(token.symbol)}>
          <ul className="vetting-drawer__dims stake-drawer__list">
            <li className="stake-drawer__stake">
              <div className="stake-drawer__text">
                <span className="stake-drawer__amount">{amount} {token.symbol}</span>
                <span className="stake-drawer__sub">
                  {valueUsd != null && <span>{usdCents(valueUsd)}</span>}
                  {valueUsd != null && <span className="stake-drawer__dot" aria-hidden="true">·</span>}
                  <a
                    className="stake-drawer__address"
                    href={solscanTokenUrl(token.mint)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={token.mint}
                    aria-label={lstHoldingSolscanLabel(token.symbol)}
                  >
                    {stakeAccountShort(token.mint)}
                  </a>
                </span>
              </div>
              <span className="stake-drawer__side">
                {actions.length > 0 && <RowActionsMenu label={lstHoldingMoreLabel(amount, token.symbol)} items={actions} />}
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
