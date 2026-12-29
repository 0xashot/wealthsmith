/**
 * JupStakeDrawer — the right-side drawer the staked-JUP row opens on the Portfolio's Staked Assets table, by a click on the
 * row or on its chip (2026-12-18, aligned with SOL staking: "can you make all this flows consistent with Solana staking?
 * e.g. the drawer, chips etc").
 *
 * StakeAccountsDrawer's shell, header, close button, three cards (Total, Value, APY) and list rows — as LstHoldingDrawer
 * does for a token holding — so the three read as one pattern. Not StakeAccountsDrawer itself: its per-stake menu takes
 * only usable items, and staked JUP's greyed items say why; changing it would risk the staked-SOL drawer.
 *
 *   Total   whole JUP, cut, never rounded up (SOL's rule) — of all the stake holds, separate unstakes included
 *   Value   the row's value
 *   APY     the owner-approved ESTIMATE ("17%") with its info icon while staked, else "—" (owner decision 2; never SOL's
 *           two decimals: an estimate has no business with them)
 *   then the stake, as one of SOL's: its amount in bold over its value and the stake account's short address (Solscan, new
 *   tab), its chip (jupStakeDrawerChip) and its own More button — what can be done to THIS stake (Unstake, Cancel
 *   Unstaking, Withdraw), no Stake More (a row action, as SOL's: the drawer's stakes have only Unstake / Withdraw) and no
 *   Manage (as SOL's drawer); disabled, as SOL's, when none of its items can be used now (2026-12-18, review). JUP in separate unstakes (started on Jupiter) is a row of its own: its amount and value,
 *   no address (those accounts are not read), a grey "Separate unstake" chip (their end dates are not read either) and
 *   Manage alone in its More button, since they can only be finished on Jupiter. With nothing else left it is the only row.
 *
 * While the JUP is ready to withdraw, the claim warning sits under the cards (the chip no longer has a tooltip): claiming
 * first may lock it again.
 *
 * The drawer decides and does nothing: the host says what each More button offers; an item opens the same dialog as the
 * row's (the host closes the drawer for it and reopens it afterwards). Closes on backdrop click, Escape or the close button;
 * focus lands on the close button on open, and the host restores focus to the row or chip that opened it.
 */
import { useEffect, useRef } from "react";
import type { JupStakeRow } from "./JupStakeFlow";
import { jupStakeState } from "../../wallet/jupStake";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { formatJup } from "../../suggestions/jupStakeExecution/jupStakeApi";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import { solscanAccountUrl } from "../StakeAccountsDrawer";
import { usdValue } from "../deployTable";
import { useScrollLock } from "../useScrollLock";
import AssetIdentity from "../AssetIdentity";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import InfoPopover from "../InfoPopover";
import RowActionsMenu, { type RowMenuItem } from "../RowActionsMenu";
import { jupDrawerMenuDisabled, jupStakeApyEstimate, jupStakeDrawerChip, wholeJupAmount } from "../jupStakeRow";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import {
  JUP_STAKE_SEPARATE_UNSTAKE_LABEL, JUP_STAKE_WITHDRAW_FIRST_BODY, JUP_STAKE_WITHDRAW_FIRST_HEADING, STAKE_LIST_APY_LABEL, STAKE_LIST_CLOSE_LABEL,
  STAKE_LIST_TITLE, STAKE_LIST_TOTAL_LABEL, STAKE_LIST_VALUE_LABEL, jupStakeSeparateMoreLabel, stakeAccountShort, stakeAccountSolscanLabel, stakeListMoreLabel,
} from "../../state/approvedCopy";

interface Props {
  position: JupStakeRow;
  /** The moment the chips are counted from (unix seconds). */
  nowSeconds: number;
  /** The stake's More button: the row's own in-app items (greyed ones with their reasons). */
  stakeActions: RowMenuItem[];
  /** The separate unstakes' More button: Manage, on Jupiter's site. */
  separateActions: RowMenuItem[];
  onClose: () => void;
}

export default function JupStakeDrawer({ position, nowSeconds, stakeActions, separateActions, onClose }: Props) {
  useScrollLock();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const s = position.jupStake;
  const iconUrl = position.icon ? resolveTokenIcon(position.icon).url : fallbackTokenUrl;
  const name = `${position.symbol}${position.protocol ? ` ${position.protocol}` : ""}`;
  const stakedRaw = BigInt(s.amountRaw), partialRaw = BigInt(s.partialRaw);
  const price = typeof position.priceUsd === "number" && position.priceUsd > 0 ? position.priceUsd : null;
  const usdOf = (raw: bigint): string | null => (price != null ? formatFeeUsd((Number(raw) / 1e6) * price) : null);
  const estimate = jupStakeApyEstimate(position);
  const chip = jupStakeDrawerChip(s, nowSeconds);
  const ready = jupStakeState(s, nowSeconds) === "ready";
  const stakedAmount = formatJup(stakedRaw);
  const stakedUsd = usdOf(stakedRaw);
  const partialAmount = formatJup(partialRaw);
  const partialUsd = usdOf(partialRaw);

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
          // An Escape that closes the APY info popover closes only the popover (SOL's drawer has none; InfoPopover is shared).
          if (e.key === "Escape" && (e.target as HTMLElement | null)?.closest?.(".info-popover")) return;
          if (e.key === "Escape") onClose();
        }}
      >
        <header className="vetting-drawer__header">
          <AssetIdentity iconUrl={iconUrl} label={position.symbol} {...(position.protocol ? { sub: position.protocol } : {})} />
          <button ref={closeRef} type="button" className="vetting-drawer__close" aria-label={STAKE_LIST_CLOSE_LABEL} onClick={onClose}>
            <ButtonIcon src={closeUrl} />
          </button>
        </header>

        <dl className="stake-drawer__cards">
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_TOTAL_LABEL}</dt>
            <dd className="stake-drawer__card-value">{wholeJupAmount(stakedRaw + partialRaw)} {position.symbol}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_VALUE_LABEL}</dt>
            <dd className="stake-drawer__card-value">{typeof position.valueUsd === "number" ? usdValue(position.valueUsd) : "—"}</dd>
          </div>
          <div className="stake-drawer__card">
            <dt className="stake-drawer__card-label">{STAKE_LIST_APY_LABEL}</dt>
            <dd className="stake-drawer__card-value">
              {estimate ? (
                // An estimate, never a sourced APY: the figure and, always, the icon that says why — as on the row.
                <span className="portfolio-table__fees">
                  {estimate.text}
                  <InfoPopover label={estimate.infoLabel} strategy="fixed">{estimate.info}</InfoPopover>
                </span>
              ) : "—"}
            </dd>
          </div>
        </dl>

        {/* The chip opens this drawer and has no tooltip, so the claim warning it carried is said here. */}
        {ready && <InfoBanner title={JUP_STAKE_WITHDRAW_FIRST_HEADING} description={JUP_STAKE_WITHDRAW_FIRST_BODY} />}

        <section className="vetting-drawer__section" aria-label={STAKE_LIST_TITLE}>
          <ul className="vetting-drawer__dims stake-drawer__list">
            {stakedRaw > 0n && (
              <li className="stake-drawer__stake">
                <div className="stake-drawer__text">
                  <span className="stake-drawer__amount">{stakedAmount} {position.symbol}</span>
                  <span className="stake-drawer__sub">
                    {stakedUsd && <span>{stakedUsd}</span>}
                    {stakedUsd && <span className="stake-drawer__dot" aria-hidden="true">·</span>}
                    {/* The stake account (Jupiter's "escrow"), on Solscan in a new tab — as each SOL stake account. */}
                    <a
                      className="stake-drawer__address"
                      href={solscanAccountUrl(s.escrow)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={s.escrow}
                      aria-label={stakeAccountSolscanLabel(s.escrow)}
                    >
                      {stakeAccountShort(s.escrow)}
                    </a>
                  </span>
                </div>
                <span className="stake-drawer__side">
                  {chip && (
                    <span className={`badge badge--${chip.tone} stake-drawer__status`} {...(chip.accessibleName ? { "aria-label": chip.accessibleName } : {})}>
                      {chip.time ? `${chip.label} ${chip.time}` : chip.label}
                    </span>
                  )}
                  {stakeActions.length > 0 && (
                    // Disabled when it offers nothing right now, as SOL's (StakeAccountsDrawer: disabled={actions.length === 0}).
                    <RowActionsMenu label={stakeListMoreLabel(stakedAmount, position.symbol, s.escrow)} items={stakeActions} disabled={jupDrawerMenuDisabled(stakeActions)} />
                  )}
                </span>
              </li>
            )}
            {partialRaw > 0n && (
              <li className="stake-drawer__stake">
                <div className="stake-drawer__text">
                  <span className="stake-drawer__amount">{partialAmount} {position.symbol}</span>
                  {/* Its value only: we read the sum in the stake account, not the separate unstakes' own accounts. */}
                  <span className="stake-drawer__sub">{partialUsd && <span>{partialUsd}</span>}</span>
                </div>
                <span className="stake-drawer__side">
                  <span className="badge badge--grey stake-drawer__status">{JUP_STAKE_SEPARATE_UNSTAKE_LABEL}</span>
                  {separateActions.length > 0 && <RowActionsMenu label={jupStakeSeparateMoreLabel(partialAmount)} items={separateActions} />}
                </span>
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
