/**
 * lendAmountEntry.fixtures — Deposit / Withdraw from the Portfolio's Kamino row with a typed amount (Ashot,
 * 2026-12-04, after a Mobbin review of Kraken / Uniswap / Glow / Base). Held here:
 *
 *   LAE-1  the field reads a plain USDC decimal, and nothing else;
 *   LAE-2  deposit: Max is all the wallet's USDC; the part beyond the USDC above the Safety Buffer is stated;
 *   LAE-3  withdraw: Max — or leaving less than 1 USDC behind — asks for everything, and says the account closes;
 *   LAE-4  the button says what is wrong until the amount is usable, and the request carries only a usable one;
 *   LAE-5  the row's menu is Deposit and Withdraw only (no Manage), greyed — never hidden — when unusable;
 *   LAE-6  the USDC above the Safety Buffer, in raw units, from the engine's own figure;
 *   LAE-7  the suggestion paths are unchanged: a card's deposit and a Rebalance's withdrawal take no typed amount;
 *   LAE-8  every state is in the gallery, and the pretend server answers the amounts it has transactions for;
 *   LAE-9  a review modal closes only on a press that starts on its backdrop;
 *   LAE-10 the row's Deposit / Withdraw prepares in place and goes straight to the wallet (a first deposit stops to show the setup).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { LEND_ENTRY_MIN_RAW, aboveBufferRawFromUsd, assessLendAmount, formatUsdcCents, parseUsdcInput, sanitizeUsdcInput, usdcRawToInput, walletUsdcOf, type LendAmountEntry } from "../lendExecution/lendAmountEntry";
import { buildLendDepositReview, buildLendRowDepositReview, buildLendRowWithdrawReview, buildLendWithdrawReview } from "../lendExecution/lendReviewModels";
import { LEND_STATES, lendWalkthroughReview, lendWalkthroughSeam } from "../../pages/lendWalkthroughFixtures";
import type { WalletPosition } from "../../wallet/walletPosition";

const DEP: LendAmountEntry = { kind: "deposit", availableRaw: "3500000000", aboveBufferRaw: "500000000", apyPct: 6.42, priceUsd: 1 };
const WD: LendAmountEntry = { kind: "withdraw", availableRaw: "15496523861", apyPct: 6.42, priceUsd: 1 };

export async function runLendAmountEntryFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");
  const code = (p: string) => readFileSync(join(root, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  add("LAE-1: the amount field takes only digits and one point (letters are dropped as typed), at most 6 decimals, and reads a plain USDC decimal", (() => {
    return parseUsdcInput("") === null && parseUsdcInput("   ") === null &&
      parseUsdcInput("1,234.5") === 1_234_500_000n && parseUsdcInput("2.5") === 2_500_000n && parseUsdcInput(".5") === 500_000n &&
      parseUsdcInput("15496.523861") === 15_496_523_861n && parseUsdcInput("7.") === 7_000_000n &&
      parseUsdcInput("1.2.3") === -1n && parseUsdcInput("1.1234567") === -1n && parseUsdcInput("-5") === -1n && parseUsdcInput("1e3") === -1n && parseUsdcInput("$5") === -1n &&
      usdcRawToInput(15_496_523_861n) === "15496.523861" && usdcRawToInput(2_500_000n) === "2.5" && usdcRawToInput(3_000_000n) === "3" &&
      parseUsdcInput(".") === null &&
      // The balance above the field reads to the cent, rounded down (Ashot, 2026-12-04): "Available: 15,496.52 USDC" (wording 2026-12-10).
      formatUsdcCents("15496523861") === "15,496.52" && formatUsdcCents("3500000000") === "3,500.00" && formatUsdcCents("14163887") === "14.16" &&
      formatUsdcCents("999999") === "0.99" && formatUsdcCents(0n) === "0.00" &&
      // Amended 2026-12-10: a Kamino vault is named by its own name (undefined for every other venue).
      /lendAvailableText\(entry\.kind, formatUsdcCents\(entry\.availableRaw\), venue, vault\?\.name\)/.test(readFileSync(join(root, "components/lend/LendReviewModal.tsx"), "utf8")) &&
      // Letters never get into the field (Ashot, 2026-12-04): digits and one point, at most 6 decimals.
      sanitizeUsdcInput("abc") === "" && sanitizeUsdcInput("12a3") === "123" && sanitizeUsdcInput("1,234.5") === "1234.5" &&
      sanitizeUsdcInput("12.5.1") === "12.51" && sanitizeUsdcInput("-5 USDC") === "5" && sanitizeUsdcInput("1e3") === "13" &&
      sanitizeUsdcInput("0.1234567") === "0.123456" && sanitizeUsdcInput(".") === "." && sanitizeUsdcInput("$2.50") === "2.50" &&
      /onChange=\{\(e\) => \{ setText\(sanitizeUsdcInput\(e\.target\.value\)\); setMaxPicked\(false\); \}\}/.test(readFileSync(join(root, "components/lend/LendReviewModal.tsx"), "utf8"));
  })(), "parse");

  add("LAE-2: deposit — Max is all the wallet's USDC; what goes beyond the USDC above the Safety Buffer is stated, and allowed", (() => {
    const max = assessLendAmount(DEP, "", true);
    const above = assessLendAmount(DEP, "400", false);
    const into = assessLendAmount(DEP, "1200", false);
    const noBuffer = assessLendAmount({ ...DEP, aboveBufferRaw: null }, "1200", false);
    const noRate = assessLendAmount({ ...DEP, apyPct: null }, "100", false);
    return max.state === "ok" && max.amountRaw === "3500000000" && max.fromBufferRaw === "3000000000" && max.staysInWalletRaw === "0" &&
      // Above the buffer only: neither line.
      above.state === "ok" && above.amountRaw === "400000000" && above.fromBufferRaw === undefined && above.staysInWalletRaw === undefined &&
      // 1,200 with 500 above the buffer: 700 from the buffer, 2,300 stays.
      into.state === "ok" && into.fromBufferRaw === "700000000" && into.staysInWalletRaw === "2300000000" &&
      // Buffer not known: no note at all — never a guess.
      noBuffer.state === "ok" && noBuffer.fromBufferRaw === undefined &&
      // Earnings at the row's live APY and price; no APY → no estimate (the deposit is still offered).
      Math.abs((above.estYearlyUsd ?? 0) - 25.68) < 1e-9 && noRate.state === "ok" && noRate.estYearlyUsd === null &&
      assessLendAmount({ ...DEP, priceUsd: null }, "100", false).estYearlyUsd === null &&
      max.closesAccount === false;
  })(), "deposit");

  add("LAE-3: withdraw — Max, or an amount leaving less than 1 USDC behind, asks for everything and says the Kamino account closes", (() => {
    const max = assessLendAmount(WD, "", true);
    const typedAll = assessLendAmount(WD, "15496.523861", false);
    const nearlyAll = assessLendAmount(WD, "15496", false);
    const part = assessLendAmount(WD, "3", false);
    const modal = readFileSync(join(root, "components/lend/LendReviewModal.tsx"), "utf8");
    return max.state === "ok" && max.amountRaw === "all" && max.approxAllRaw === "15496523861" && max.closesAccount &&
      typedAll.amountRaw === "all" && typedAll.closesAccount &&
      // 0.523861 would be left: under the minimum, so everything — never a stranded remainder.
      nearlyAll.amountRaw === "all" && nearlyAll.closesAccount &&
      part.state === "ok" && part.amountRaw === "3000000" && part.remainingRaw === "15493523861" && !part.closesAccount &&
      // One line (Ashot: "Yes, one line"), shown only for everything.
      /assessment\.closesAccount \? LEND_CLOSES_ACCOUNT_NOTE : null/.test(modal) &&
      readFileSync(join(root, "state/approvedCopy.ts"), "utf8").includes('LEND_CLOSES_ACCOUNT_NOTE = "Closes your Kamino account · ~0.024 SOL back"');
  })(), "withdraw");

  add("LAE-4: until the amount is usable the button stays Deposit / Withdraw, disabled, the line under the field says why, and the request carries only a usable amount", (() => {
    const states = (e: LendAmountEntry) => ["", "abc", "0.5", "999999", "5"].map((t) => assessLendAmount(e, t, false));
    const [empty, invalid, small, tooMuch, ok] = states(DEP);
    const modal = code("components/lend/LendReviewModal.tsx");
    const section = code("components/lend/LendExecutionSection.tsx");
    return empty.state === "empty" && invalid.state === "invalid" && small.state === "below_min" && tooMuch.state === "too_much" && ok.state === "ok" &&
      [empty, invalid, small, tooMuch].every((a) => a.amountRaw === null) && LEND_ENTRY_MIN_RAW === 1_000_000n &&
      assessLendAmount(DEP, "0", false).state === "empty" &&
      // The modal hands the section the typed request and a blocked label; the section renders a DISABLED primary for it.
      /amountRaw=\{assessment \? assessment\.amountRaw \?\? "0" : review\.amountRaw\}/.test(modal) &&
      /blockedLabel=\{assessment \? blockedLabelFor\(review\.kind, assessment\) : null\}/.test(modal) &&
      /if \(blockedLabel != null && \(entry === "continue" \|\| entry === "relink"\)\)/.test(section) &&
      /review-modal__primary-action--disabled" aria-disabled="true"/.test(section) &&
      // The disabled button keeps its own label — Deposit / Withdraw — and never "Enter an Amount" (Ashot, 2026-12-04).
      /return a\.state === "ok" \? null : lendContinueLabel\(kind\);/.test(modal) &&
      // The row's deposit has no key-fact bullets and no "stays in USDC" sentence; its three figures are always shown.
      buildLendRowDepositReview({ id: "d", walletUsdcRaw: "1", aboveBufferRaw: null, apyPct: null, priceUsd: null }).keyFacts.length === 0 &&
      !/stays in USDC/.test(buildLendRowDepositReview({ id: "d", walletUsdcRaw: "1", aboveBufferRaw: null, apyPct: null, priceUsd: null }).description) &&
      /\{entry\?\.kind === "deposit" && assessment && \(\(\) => \{/.test(modal) &&
      // The field takes focus and is inside the focus trap.
      /\(inputRef\.current \?\? closeRef\.current\)\?\.focus\(\)/.test(modal) && /input:not\(\[disabled\]\)/.test(modal);
  })(), "blocked button");

  add("LAE-5: the Kamino row's menu is Deposit and Withdraw only — no Manage — each greyed, never hidden, when it cannot be used", (() => {
    const yieldCard = code("components/PortfolioYieldStrategies.tsx");
    const menu = code("components/RowActionsMenu.tsx");
    const real = code("components/RealWalletPortfolio.tsx");
    const usdc = (amount: string, extra: Partial<WalletPosition> = {}) => ({ id: amount, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", type: "token", detection: "direct_wallet_balance", amount, priceUsd: 1, ...extra }) as unknown as WalletPosition;
    const w = walletUsdcOf([usdc("14163887"), usdc("1000000"), usdc("5000000", { detection: "protocol_api" } as Partial<WalletPosition>)]);
    return /label: lendContinueLabel\("deposit"\)/.test(yieldCard) && /label: lendContinueLabel\("withdraw"\)/.test(yieldCard) &&
      /disabled: walletUsdc\.raw < LEND_ENTRY_MIN_RAW/.test(yieldCard) && /disabled: positionRaw == null/.test(yieldCard) &&
      // Only the Kamino USDC row gets them; every other row keeps its Manage link (no in-app actions → Manage).
      /if \(!isKaminoUsdcRow\(p\)\) return \[\];/.test(yieldCard) && !/Manage/.test(yieldCard.replace(/onManageOpen/g, "")) &&
      // A disabled item is announced and inert.
      /"aria-disabled": true/.test(menu) && /if \(item\.disabled\) return;/.test(menu) &&
      // The real Portfolio uses it, with the wallet's own USDC and the rail's above-buffer figure.
      /<PortfolioYieldStrategies/.test(real) && /walletUsdc=\{walletUsdcOf\(liquid\)\}/.test(real) && /aboveBufferRaw=\{rail\.walletUsdcAboveBufferRaw \?\? null\}/.test(real) &&
      // Exact-mint, direct wallet balances only.
      w.raw === 15_163_887n && w.priceUsd === 1;
  })(), "row menu");

  add("LAE-6: the USDC above the Safety Buffer, raw — rounded down to cents, never more than the wallet holds; 0 is an answer, unknown is null", (() => {
    return aboveBufferRawFromUsd({ aboveBufferUsd: 500, walletUsdcRaw: 3_500_000_000n, walletUsdcUsd: 3500 }) === "500000000" &&
      aboveBufferRawFromUsd({ aboveBufferUsd: 0, walletUsdcRaw: 3_500_000_000n, walletUsdcUsd: 3500 }) === "0" &&
      aboveBufferRawFromUsd({ aboveBufferUsd: null, walletUsdcRaw: 3_500_000_000n, walletUsdcUsd: 3500 }) === null &&
      aboveBufferRawFromUsd({ aboveBufferUsd: 9999, walletUsdcRaw: 3_500_000_000n, walletUsdcUsd: 3500 }) === "3500000000" &&
      aboveBufferRawFromUsd({ aboveBufferUsd: 12.345678, walletUsdcRaw: 100_000_000n, walletUsdcUsd: 100 }) === "12340000" &&
      /walletUsdcAboveBufferRaw: directLending\.aboveBufferRaw/.test(code("suggestions/useRailSuggestions.ts"));
  })(), "above buffer");

  add("LAE-7: the suggestion paths are unchanged — the deposit card and a Rebalance withdrawal take no typed amount", (() => {
    const card = buildLendDepositReview({ id: "c", amountRaw: "2600000000", measuredApyPct: 4.17 });
    const rb = buildLendWithdrawReview({ id: "r", amountRaw: "7650000000" });
    const row = buildLendRowDepositReview({ id: "d", walletUsdcRaw: "1", aboveBufferRaw: null, apyPct: null, priceUsd: null });
    const roww = buildLendRowWithdrawReview({ id: "w", positionRaw: "5000000", apyPct: 6.42, priceUsd: 1 });
    return card.amountEntry === undefined && rb.amountEntry === undefined &&
      row.amountEntry?.kind === "deposit" && row.title === "Deposit USDC into Kamino" && row.handoff === undefined &&
      roww.amountEntry?.kind === "withdraw" && roww.amountEntry.availableRaw === "5000000" && roww.keyFacts.length === 0 &&
      // AMENDED 2026-12-11 (Ashot): the Rebalance's withdrawal has no key-fact bullets either.
      rb.keyFacts.length === 0;
  })(), "suggestion paths");

  add("LAE-8: every row state is in the gallery (28), opening with its amount; the pretend server answers 2.5 / 5 / 3 / everything and nothing else", await (async () => {
    const keys = ["row-deposit", "row-deposit-typed", "row-deposit-buffer", "row-deposit-too-much", "row-deposit-below-min", "row-deposit-max", "row-deposit-no-rate",
      "row-deposit-no-buffer", "row-deposit-first", "row-deposit-relink", "row-deposit-relink-declined", "row-deposit-no-wallet", "row-deposit-declined", "row-deposit-server-down",
      "row-deposit-chain-fails", "row-deposit-other-amount", "row-withdraw", "row-withdraw-typed", "row-withdraw-all", "row-withdraw-max", "row-withdraw-nearly-all",
      "row-withdraw-below-min", "row-withdraw-relink", "row-withdraw-declined", "row-withdraw-chain-fails", "row-withdraw-too-much"];
    const found = keys.map((k) => LEND_STATES.find((s) => s.key === k));
    if (found.some((s) => s == null) || !LEND_STATES.some((s) => s.key === "row-menu") || !LEND_STATES.some((s) => s.key === "row-menu-unusable")) return false;
    const reviewsOk = found.every((s) => lendWalkthroughReview(s!).amountEntry?.initialText === s!.row!.text) &&
      lendWalkthroughReview(found[6]!).apyText === null && lendWalkthroughReview(found[7]!).amountEntry?.aboveBufferRaw === null;
    const typed = found[1]!;
    const seam = lendWalkthroughSeam(typed);
    const ask = (amountRaw: string) => seam.planFetcher!({ kind: "deposit", wallet: typed.tx.wallet, amountRaw, actionId: "x" } as never);
    const okAnswer = await ask("2500000");
    const otherAnswer = await ask("1200000000");
    return reviewsOk && okAnswer.ok === true && otherAnswer.ok === false;
  })(), "gallery");

  add("LAE-10: the row's Deposit / Withdraw has no review step — the button prepares in place and the wallet opens; only a FIRST deposit (account setup) stops to show it", (() => {
    const flow = code("components/lend/LendFlowSection.tsx");
    const section = code("components/lend/LendExecutionSection.tsx");
    const modal = code("components/lend/LendReviewModal.tsx");
    return /direct=\{entry != null\}/.test(modal) && /direct=\{direct\}/.test(section) &&
      // Straight to the wallet once per plan, with no second fetch — unless the plan opens a Kamino account.
      /if \(!direct \|\| frozen \|\| demo \|\| state\.phase !== "ready" \|\| state\.plan == null \|\| needsReview\) return;/.test(flow) &&
      /const needsReview = state\.plan\?\.terms\.firstTimeSetup === true;/.test(flow) && /onApprove\(true\);/.test(flow) && /if \(wallet != null && !justPrepared\)/.test(flow) &&
      // The button says what is happening; the field is locked meanwhile; Cancel stays visible, usable only before the wallet.
      /lendPreparingLabel\(kind\)/.test(flow) && /LEND_AWAITING_WALLET : state\.phase === "confirming" \? LEND_CONFIRMING/.test(flow) &&
      /disabled=\{!canCancel\}/.test(flow) && /disabled=\{locked\}/.test(modal) &&
      /onStepChange\(direct \? \{ active: false, busy: true/.test(section) &&
      readFileSync(join(root, "state/approvedCopy.ts"), "utf8").includes('"Preparing Deposit" : "Preparing Withdrawal"');
  })(), "direct");

  add("LAE-9: a modal closes only on a press that STARTS on its backdrop — selecting the amount and letting go outside the modal never closes it", (() => {
    const files = ["components/SuggestionReviewModal.tsx", "components/lend/LendReviewModal.tsx", "components/stake/StakeReviewModal.tsx", "components/tokenCleanup/BurnReviewModal.tsx"];
    const src = files.map((f) => readFileSync(join(root, f), "utf8"));
    // Found 2026-12-04 ("the modal sometimes disappears"): a click whose press began inside the dialog and ended on
    // the backdrop is dispatched to the backdrop, so `onClick={onClose}` closed the review mid-edit.
    const marker = 'className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}';
    return src.every((t) => !/className="modal-scrim" onClick=/.test(t)) && src.reduce((n, t) => n + t.split(marker).length - 1, 0) === 6;
  })(), "backdrop close");

  add("LAE-10: a greyed Deposit on a USDC lending row says why — less than 1 USDC in the wallet (Ashot, 2026-12-21)", (() => {
    const yieldCard = code("components/PortfolioYieldStrategies.tsx");
    const items = yieldCard.split("disabled: walletUsdc.raw < LEND_ENTRY_MIN_RAW,").length - 1;
    const reasons = (yieldCard.match(/disabled: walletUsdc\.raw < LEND_ENTRY_MIN_RAW,\s*disabledReason: LEND_DEPOSIT_MIN_WALLET_REASON,/g) ?? []).length;
    const copy = /export const LEND_DEPOSIT_MIN_WALLET_REASON = "Needs at least 1 USDC in your wallet";/.test(code("state/approvedCopy.ts"));
    return items === 3 && reasons === 3 && copy;
  })(), "deposit reason");

  return checks;
}
