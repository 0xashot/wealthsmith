/**
 * stakeAmountEntry.fixtures — the native-stake row's own Stake More with a typed amount (Ashot, 2026-12-05, "the same
 * as Kamino"). Unstake keeps its picker of whole stakes ("keep my picker"). Held here:
 *
 *   SAE-1  the field keeps a plain SOL decimal (digits, one point, at most 9 decimals);
 *   SAE-2  Max = the wallet's SOL less the 0.1 SOL reserve and the account's rent, never the reserve;
 *   SAE-3  when Stake More can't be used, why — and what the wallet would need (exactly 1 SOL + reserve + rent);
 *   SAE-4  wiring: Stake More greyed with its reason on hover/focus, Unstake the picker, the press straight to the wallet.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import {
  STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS, STAKE_ENTRY_FEE_RESERVE_LAMPORTS, assessStakeAmount, lamportsToSolInput, parseSolInput, sanitizeSolInput,
  stakeEntryAvailableLamports, stakeMoreUnavailable,
} from "../stakeExecution/stakeAmountEntry";
import { NATIVE_STAKE_MIN_DELEGATION_LAMPORTS } from "../stakeExecution/nativeStakeVerification";
import { stakeMoreUnavailableTooltip } from "../../state/approvedCopy";

const SOL = 1_000_000_000n;

export async function runStakeAmountEntryFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  add("SAE-1: the field keeps a plain SOL decimal — digits, one point, at most 9 decimals", (() => {
    return sanitizeSolInput("1,2a.5.9") === "12.59" && sanitizeSolInput("0.1234567891") === "0.123456789" && sanitizeSolInput("-3 SOL") === "3" &&
      parseSolInput("2.5") === 2_500_000_000n && parseSolInput(".5") === 500_000_000n && parseSolInput("") === null && parseSolInput(".") === null &&
      parseSolInput("1.2.3") === -1n && parseSolInput("0.0000000001") === -1n &&
      lamportsToSolInput(12_398_300_000n) === "12.3983" && lamportsToSolInput(2n * SOL) === "2";
  })(), "field");

  add("SAE-2: Stake More — Max is the wallet's SOL less the 0.1 SOL reserve and the account's rent, never the reserve", (() => {
    const entry = { walletLamports: (12_500_000_000n).toString(), apyPct: 7, priceUsd: 150 };
    const available = stakeEntryAvailableLamports(entry);
    // 12.5 − 0.1 − 0.00166624 = 12.39833376 → 12.3983, rounded down to 0.0001 SOL.
    const max = assessStakeAmount(entry, "", true);
    const two = assessStakeAmount(entry, "2", false);
    const tooMuch = assessStakeAmount(entry, "12.4", false);
    const small = assessStakeAmount(entry, "0.5", false);
    const poor = stakeEntryAvailableLamports({ walletLamports: "50000000" });
    return available === 12_398_300_000n && max.state === "ok" && max.amountLamports === "12398300000" &&
      two.state === "ok" && two.amountLamports === "2000000000" && two.staysInWalletLamports === (12_500_000_000n - 2n * SOL - STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS).toString() &&
      two.estYearlyUsd != null && Math.abs(two.estYearlyUsd - 21) < 1e-9 &&
      tooMuch.state === "too_much" && small.state === "below_min" && poor === 0n &&
      assessStakeAmount({ ...entry, apyPct: null }, "2", false).estYearlyUsd === null;
  })(), "stake max");

  add("SAE-3: a Stake More that can't be used says why — the wallet needs 1 SOL + the 0.1 SOL reserve + the account's deposit", (() => {
    const needed = NATIVE_STAKE_MIN_DELEGATION_LAMPORTS + STAKE_ENTRY_FEE_RESERVE_LAMPORTS + STAKE_ACCOUNT_RENT_ESTIMATE_LAMPORTS;
    // Ashot's wallet on 2026-12-05: 0.0906 SOL.
    const poor = stakeMoreUnavailable(90_600_000n);
    // Exactly enough after rounding Max down to 0.0001 SOL: usable. One lamport short of a whole 1 SOL Max: not.
    const enough = stakeMoreUnavailable(needed);
    const justShort = stakeMoreUnavailable(needed - 1n);
    const tip = stakeMoreUnavailableTooltip("1.1017", "0.0906");
    return poor != null && poor.neededLamports === needed && poor.walletLamports === 90_600_000n &&
      enough === null && justShort != null && stakeMoreUnavailable(60n * SOL) === null &&
      tip.includes("1.1017 SOL") && tip.includes("0.0906 SOL") && tip.includes("1 SOL to stake") && tip.includes("0.1 SOL kept for fees");
  })(), "unavailable");

  add("SAE-4: wiring — Stake More greyed with its reason (hover and focus), Unstake the picker, the press straight to the wallet", (() => {
    const src = (p: string) => readFileSync(join(root, p), "utf8");
    const row = src("components/PortfolioStakedAssets.tsx");
    const menu = src("components/RowActionsMenu.tsx");
    const flow = src("components/stake/StakeFlowSection.tsx");
    const modal = src("components/stake/StakeReviewModal.tsx");
    return /const unavailable = stakeMoreUnavailable\(walletSol\.lamports\);/.test(row) && /disabled: true, onClick: \(\) => \{\},/.test(row) &&
      /disabledReason: stakeMoreUnavailableTooltip\(solUp\(unavailable\.neededLamports\)/.test(row) &&
      // Unstake and Withdraw are the reviews they always were — the picker of whole stakes.
      /\[reviews\.unstake, reviews\.withdraw\]\.flatMap/.test(row) && !/amountLamports/.test(row) &&
      /walletSol=\{walletSolLamportsOf\(liquid\)\}/.test(src("components/RealWalletPortfolio.tsx")) &&
      // The tooltip: aria-disabled (still focusable), described by the tip, shown on hover and on KEYBOARD focus.
      /item\.disabled && item\.disabledReason \?/.test(menu) && /aria-describedby=\{tipId\}/.test(menu) && /role="tooltip" id=\{tipId\}/.test(menu) &&
      /\.portfolio-table__menu-tip-wrap:has\(\.onboarding-menu__item:focus-visible\) \.portfolio-table__menu-tip/.test(src("styles/dashboard.css")) &&
      /if \(!direct \|\| frozen \|\| demo \|\| state\.phase !== "ready" \|\| state\.plan == null\) return;/.test(flow) && /onApprove\(true\);/.test(flow) &&
      /if \(wallet != null && !justPrepared\) \{/.test(flow) &&
      /direct=\{entry != null\}/.test(modal) && /blockedLabel=\{assessment && assessment\.state !== "ok" \? stakeContinueLabel\(review\.kind\) : null\}/.test(modal) &&
      // Only Stake More types an amount: the picker stays the picker.
      /const choosing = review\.kind === "unstake" && accounts\.length > 1;/.test(modal);
  })(), "wiring");

  return checks;
}
