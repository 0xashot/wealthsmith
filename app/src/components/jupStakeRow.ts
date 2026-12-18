/**
 * jupStakeRow — what the staked-JUP row says and offers beside its figures: its chip, its estimated rate, its menu, and
 * the chips of its stake drawer (2026-12-17). PURE. The facts come from wallet/jupStake.ts, the words from approvedCopy,
 * and what is allowed from the same rule the server decides with (jupStakeStateRefusal).
 *
 * ALIGNED WITH SOL STAKING (2026-12-18, "can you make all this flows consistent with Solana staking? e.g. the drawer,
 * chips etc"): the chip has the staked-SOL row's words and screen-reader sentence ("… View stakes"), opens the stake
 * drawer as SOL's does (the host adds the click), and has no tooltip and no phone line (SOL's chips have neither; on a
 * phone a tap on the row opens the drawer). The menu hides Withdraw while the JUP is simply unstaking, as SOL's does —
 * the time is on the chip.
 */
import type { RowStatus } from "./EarningAssetsCard";
import type { RowMenuItem } from "./RowActionsMenu";
import type { WalletPosition } from "../wallet/walletPosition";
import { JUP_STAKE_READY_MARGIN_SECONDS, jupStakeApyEstimateDisplay, jupStakeRateEstimatePct, jupStakeState, type JupStakeApyEstimateDisplay, type JupStakeState } from "../wallet/jupStake";
import { epochEndsInText } from "../suggestions/stakeExecution/stakeFlow";
import { JUP_STAKE_MIN_ADD_RAW, jupStakeStateRefusal } from "../suggestions/jupStakeExecution/jupStakeAmounts";
import type { JupStakeAction } from "../suggestions/jupStakeExecution/jupStakeContracts";
import type { JupStakeIdentity } from "../wallet/walletPosition";
import { formatJupExact } from "../suggestions/jupStakeExecution/jupStakeApi";
import {
  JUP_STAKE_ADD_NEEDS_JUP, JUP_STAKE_ADD_NOT_STAKED, JUP_STAKE_ADD_UNSTAKING, JUP_STAKE_ALMOST_READY_LABEL,
  JUP_STAKE_NOTHING_TO_UNSTAKE, JUP_STAKE_PARTIAL_FIRST, JUP_STAKE_WAITING_ON_PARTIAL_LABEL, stakeListStatusDetail, stakeListStatusLabel,
  stakeRowUpdateLabel, stakeRowUpdatesAccessibleName, stakeShortDuration,
} from "../state/approvedCopy";

/** "about 5 days" → "~5 days", as on the chips. */
export const approxTime = (text: string | null): string | null => (text ? text.replace(/^about /, "~") : null);

/** The time left of a running unstake, as the chips say it ("~5 days"), or null. */
const readyInOf = (s: JupStakeIdentity, nowSeconds: number): string | null =>
  s.unlockAt == null ? null : approxTime(epochEndsInText(s.unlockAt - nowSeconds));

/**
 * The staked-JUP row's chip: grey while it waits, blue once it can be withdrawn HERE, none while it is simply staked. The
 * wait over with a separate unstake still open is grey: Withdraw is greyed until that is finished on Jupiter. The
 * screen-reader sentence is the staked-SOL chip's ("Unstaking. Ready in ~5 days. View stakes"); the host makes it a button
 * that opens the stake drawer.
 */
export function jupStakeRowStatus(p: WalletPosition, nowSeconds: number): RowStatus | null {
  if (!p.jupStake) return null;
  const state = jupStakeState(p.jupStake, nowSeconds);
  const own = (label: string): RowStatus => ({ label, tone: "grey", accessibleName: `${label}. View stakes` });
  if (state === "ready" && p.jupStake.partialRaw !== "0") return own(JUP_STAKE_WAITING_ON_PARTIAL_LABEL);
  if (state === "ready") return { label: stakeRowUpdateLabel("ready"), tone: "info", accessibleName: stakeRowUpdatesAccessibleName(["ready"], null, null) };
  if (state === "almost_ready") return own(JUP_STAKE_ALMOST_READY_LABEL);
  if (state !== "unstaking" || p.jupStake.unlockAt == null) return null;
  const readyIn = readyInOf(p.jupStake, nowSeconds);
  return { label: stakeRowUpdateLabel("unstaking"), detail: stakeShortDuration(readyIn), tone: "grey", accessibleName: stakeRowUpdatesAccessibleName(["unstaking"], readyIn, null) };
}

/** The staked-JUP row's estimated rate, whole percent — an estimate has no business with decimals. AMENDED 2026-12-18
 * (aligned with SOL staking): shown in every state, as SOL's row keeps its APY while its stake cools down. */
export function jupStakeApyEstimate(p: WalletPosition): JupStakeApyEstimateDisplay | null {
  return jupStakeApyEstimateDisplay(p.jupStake ? jupStakeRateEstimatePct(p.jupStake) : null);
}

/**
 * Est. earnings in dollars a year for `valueUsd` of staked JUP at the estimated rate — the owner, 2026-12-18 ("yes", to
 * showing it like SOL's "+$X/yr", with the same info icon). Display only: computed where it is shown, never stored in a
 * position or the engine (`apy` stays null). Null without a value or a believable rate.
 */
export function jupStakeEarningsEstimateUsd(p: WalletPosition, valueUsd: number | null = typeof p.valueUsd === "number" ? p.valueUsd : null): number | null {
  const pct = p.jupStake ? jupStakeRateEstimatePct(p.jupStake) : null;
  return pct == null || valueUsd == null || !(valueUsd > 0) ? null : (valueUsd * pct) / 100;
}

/**
 * The row's menu: which of the four actions are there, and why one is greyed. Manage (vote.jup.ag) follows them.
 *   staked         Stake More, Unstake
 *   unstaking      Stake More (greyed), Cancel Unstaking (greyed in the last two minutes) — and, while a separate unstake is
 *                  open, Withdraw greyed with that: it blocks Withdraw after the wait too, and the menu is the one place
 *                  that says what to do
 *   ready          Stake More (greyed), Withdraw (greyed while a separate unstake is open)
 *   partial only   nothing here: the row has nothing to do in the app, so its menu is Manage alone, like SOL's rows with
 *                  nothing to do in the app. Once the separate unstakes are finished on Jupiter the stake account is empty
 *                  and the row is gone — there is never anything to withdraw here.
 * AMENDED 2026-12-18 (aligned with SOL staking): Withdraw is HIDDEN while the JUP is simply unstaking, as SOL's row hides
 * it while a stake cools down — the time left is on the chip. (It was greyed with the time left: this lane's own choice.)
 * A wallet with no staked JUP has no row, so nothing here can offer a first stake.
 */
export function jupStakeRowActions(p: WalletPosition, walletJupRaw: bigint, nowSeconds: number): Array<{ action: JupStakeAction; disabledReason: string | null }> {
  const s = p.jupStake;
  if (!s) return [];
  const state = jupStakeState(s, nowSeconds);
  const partialOpen = s.partialRaw !== "0";
  const shown: JupStakeAction[] = state === "staked" ? ["add", "unstake"] : state === "ready" ? ["add", "withdraw"]
    : state === "partial_only" ? [] : ["add", "cancel_unstake", ...(partialOpen ? (["withdraw"] as const) : [])];
  const stake = { amountRaw: s.amountRaw, partialRaw: s.partialRaw, maxLock: s.maxLock, startsAt: 0, endsAt: s.unlockAt ?? 0 };
  const why = (action: JupStakeAction): string | null => {
    // Withdraw by the row's own "ready" (JUP_STAKE_READY_MARGIN_SECONDS after the end), so it is never offered before the chip says so.
    const refusal = jupStakeStateRefusal(action, stake, action === "withdraw" ? nowSeconds - JUP_STAKE_READY_MARGIN_SECONDS : nowSeconds);
    if (refusal == null) return action === "add" && walletJupRaw < JUP_STAKE_MIN_ADD_RAW ? JUP_STAKE_ADD_NEEDS_JUP : null;
    // "Cancel unstaking to stake more" only while it can still be canceled.
    if (action === "add") return state === "unstaking" ? JUP_STAKE_ADD_UNSTAKING : JUP_STAKE_ADD_NOT_STAKED;
    if (action === "unstake") return JUP_STAKE_NOTHING_TO_UNSTAKE;
    // A separate unstake blocks Withdraw after the wait as well: say that, not the time left (screens review).
    if (refusal === "partial_unstake_open" || (action === "withdraw" && partialOpen)) return JUP_STAKE_PARTIAL_FIRST;
    return state === "unstaking" && s.unlockAt != null ? stakeListStatusDetail("unstaking", readyInOf(s, nowSeconds), null) : JUP_STAKE_ALMOST_READY_LABEL;
  };
  return shown.map((action) => ({ action, disabledReason: why(action) }));
}

/**
 * The drawer stake's own More button: the row's items without Stake More (2026-12-18, review) — as SOL's drawer, a stake
 * offers only what is done TO it (Unstake, Cancel Unstaking, Withdraw); Stake More stays the row's, even though JUP's goes
 * into this same stake account. Greyed items keep their reasons; the drawer disables the button when all are greyed.
 */
export function jupStakeDrawerActions(p: WalletPosition, walletJupRaw: bigint, nowSeconds: number): Array<{ action: JupStakeAction; disabledReason: string | null }> {
  return jupStakeRowActions(p, walletJupRaw, nowSeconds).filter(({ action }) => action !== "add");
}

/** The drawer stake's More button is disabled when every item in it is greyed — SOL's drawer disables an empty one. */
export const jupDrawerMenuDisabled = (items: RowMenuItem[]): boolean => items.every((i) => i.kind === "button" && i.disabled === true);

/** A chip in the stake drawer: its words, its tone (StakeAccountsDrawer's), its time ("~5d") and its screen-reader sentence. */
export interface JupStakeDrawerChip { label: string; tone: "success" | "grey" | "info"; time: string | null; accessibleName: string | null }

/**
 * The chip of the drawer's main stake — SOL's stake-list chips: green "Active" while staked, grey "Unstaking ~5d" (heard as
 * "Unstaking. Ready in ~5 days"), blue "Ready to withdraw"; and JUP's own two: grey "Almost ready to withdraw" and, with a
 * separate unstake still open after the wait, grey "Waiting on separate unstake". Null when nothing is staked here.
 */
export function jupStakeDrawerChip(s: JupStakeIdentity, nowSeconds: number): JupStakeDrawerChip | null {
  const state: JupStakeState = jupStakeState(s, nowSeconds);
  if (state === "partial_only") return null;
  if (state === "staked") return { label: stakeListStatusLabel("active") ?? "Active", tone: "success", time: null, accessibleName: null };
  if (state === "almost_ready") return { label: JUP_STAKE_ALMOST_READY_LABEL, tone: "grey", time: null, accessibleName: null };
  if (state === "ready") {
    return s.partialRaw !== "0"
      ? { label: JUP_STAKE_WAITING_ON_PARTIAL_LABEL, tone: "grey", time: null, accessibleName: null }
      : { label: stakeListStatusLabel("ready") ?? "Ready to withdraw", tone: "info", time: null, accessibleName: null };
  }
  const label = stakeListStatusLabel("unstaking") ?? "Unstaking";
  const readyIn = readyInOf(s, nowSeconds);
  const detail = stakeListStatusDetail("unstaking", readyIn, null);
  return { label, tone: "grey", time: stakeShortDuration(readyIn), accessibleName: detail ? `${label}. ${detail}` : null };
}

/** The drawer's Total card: WHOLE JUP, cut, never rounded up (StakeAccountsDrawer's rule for SOL). Under 1 JUP the exact
 * amount, so the card never reads "0" (nor "1.00" for 0.999999). */
export function wholeJupAmount(raw: bigint): string {
  const whole = raw / 1_000_000n;
  return whole > 0n ? whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") : formatJupExact(raw);
}
