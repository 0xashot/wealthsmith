/**
 * lstSwap.fixtures — Add and Convert to SOL on an LST's Portfolio row (2026-12-10).
 *   LSW-1 which rows qualify: the four LSTs by mint, held in the wallet, with a raw balance — nothing else
 *   LSW-2 the amounts: Add up to the wallet's SOL less the 0.1 SOL reserve; Convert up to the balance; Max = all of it
 *   LSW-3 the swap built: SOL → token / token → SOL, exact-in, one leg, the LST categories
 *   LSW-4 the swap flow lets it through: approved pairs, in-app confirm, one route enough — and nothing more opened up
 *   LSW-5 wiring: the rows' menu, the modal's two steps, the walkthrough runs it in Demo Mode, the copy
 *   LSW-6 Try Again / Refresh prepare the same swap again in place; only Back returns to the first page (2026-12-30)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import {
  LST_SWAP_MIN_RAW, LST_SWAP_MIN_USD, assessLstAmount, buildLstSwapLeg, formatLstAmount, lstAddAvailableLamports, lstAddEntry, lstAddUsable,
  lstAddNeededLamports, lstConvertEntry, lstMaxInput, lstMinRaw, lstRowOf, type LstRow,
} from "../swapExecution/lstSwapEntry";
import { classifySwapPair } from "../swapQuote/swapPairRegistry";
import { executionReducer, initialExecutionState, type ExecutionState } from "../swapExecution/executionLifecycle";
import { swapStepBusy, swapStepLeft } from "../../components/swapExecution/swapConfirmPresentation";
import { IN_APP_CONFIRM_CATEGORIES } from "../swapExecution/swapHandoffType";
import { SINGLE_ROUTE_EXECUTION_CATEGORIES } from "../swapExecution/executionOffer";
import { SUPPORTED_LSTS } from "../../wallet/lstUnderlyingNormalization";
import {
  lstAddUnavailableTooltip, LST_ROW_ADD_LABEL, LST_TOO_SMALL_BODY, LST_TOO_SMALL_HEADING, LST_ROW_CONVERT_LABEL, lstAvailableText, lstBelowMinText, lstContinueLabel, lstSwapDescription, lstSwapTitle, lstTooMuchText,
} from "../../state/approvedCopy";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JITO = SUPPORTED_LSTS.jitosol.mint;
const row = (over: Record<string, unknown> = {}) =>
  ({ mint: JITO, type: "lst", detection: "recognized_lst_mint", amount: "15820000000", decimals: 9, priceUsd: 178, ...over }) as Parameters<typeof lstRowOf>[0];

export function runLstSwapFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const root = join(process.cwd(), "src");

  /* LSW-1 */
  const jito = lstRowOf(row());
  add("LSW-1: a JitoSOL row held in the wallet qualifies — symbol from the app's identity, raw balance, price",
    jito != null && jito.symbol === "JitoSOL" && jito.balanceRaw === 15_820_000_000n && jito.priceUsd === 178 && jito.decimals === 9, JSON.stringify(jito, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  add("LSW-1: all four LSTs qualify by mint",
    Object.values(SUPPORTED_LSTS).every((l) => lstRowOf(row({ mint: l.mint }))?.mint === l.mint), "four");
  const notRows = [
    lstRowOf(row({ mint: USDC })), lstRowOf(row({ mint: "So11111111111111111111111111111111111111111" })), lstRowOf(row({ type: "token" })),
    lstRowOf(row({ detection: "protocol_api" })), lstRowOf(row({ amount: "15.82" })), lstRowOf(row({ amount: "0" })), lstRowOf(row({ decimals: 6 })),
    lstRowOf(row({ mint: "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm" })), // INF: a Sanctum LST, not one of the four
  ];
  add("LSW-1: not a qualifying row — another mint, a non-LST type, a protocol position, a non-raw or empty amount, other decimals, a Sanctum LST outside the four",
    notRows.every((r) => r === null), notRows.map((r) => (r ? "row" : "null")).join(","));
  add("LSW-1: an unpriced row still qualifies (no dollar line, nothing else changes)", lstRowOf(row({ priceUsd: null }))?.priceUsd === null, "unpriced");

  /* LSW-2 */
  const token = jito as LstRow;
  const addEntry = lstAddEntry(token, { lamports: 60_100_000_000n, priceUsd: 150 });
  add("LSW-2: Add's available SOL is the wallet's less the 0.1 SOL reserve, rounded down to 0.0001 — never below zero",
    addEntry.availableRaw === 60_000_000_000n && lstAddAvailableLamports(1_234_567_891n) === 1_134_500_000n && lstAddAvailableLamports(100_000_000n) === 0n &&
    lstAddAvailableLamports(50_000_000n) === 0n && formatLstAmount(addEntry.availableRaw) === "60.0000", formatLstAmount(addEntry.availableRaw));
  // Amended 2026-12-11: the minimum is about $3 — the fixed network fee against the minor pairs' 0.5% cost limit
  // refused Add 0.01 SOL (≈ $0.57) on a real wallet. $3 at the unit's price, rounded up to 0.0001; 0.05 without a price.
  add("LSW-2: the minimum is $3 at the unit's price (rounded up to 0.0001), or 0.05 without a price",
    LST_SWAP_MIN_USD === 3 && lstMinRaw({ priceUsd: 150 }) === 20_000_000n && lstMinRaw({ priceUsd: 57 }) === 52_700_000n &&
    lstMinRaw({ priceUsd: null }) === LST_SWAP_MIN_RAW && LST_SWAP_MIN_RAW === 50_000_000n, String(lstMinRaw({ priceUsd: 57 })));
  add("LSW-2: Add is usable only with at least the minimum to spare beyond the 0.1 SOL reserve",
    lstAddUsable(addEntry) && lstAddUsable(lstAddEntry(token, { lamports: 120_000_000n, priceUsd: 150 })) &&
    !lstAddUsable(lstAddEntry(token, { lamports: 119_999_999n, priceUsd: 150 })) && !lstAddUsable(lstAddEntry(token, { lamports: 149_999_999n, priceUsd: null })), "reserve + minimum");
  const a = (t: string, max = false, e = addEntry) => assessLstAmount(e, t, max);
  add("LSW-2: the field — empty, not a number, under 0.01, more than available, and a usable amount with its dollar value",
    a("").state === "empty" && a("0").state === "empty" && a("1.2.3").state === "invalid" && a("abc").state === "invalid" && a("0.009").state === "below_min" &&
    a("60.0001").state === "too_much" && a("12.5").state === "ok" && a("12.5").amountRaw === 12_500_000_000n && a("12.5").typedUsd === 1875 &&
    a("0.0199").state === "below_min" && a("0.02").amountRaw === 20_000_000n, `${a("12.5").state} ${a("12.5").typedUsd}`);
  const small = lstConvertEntry({ ...token, balanceRaw: 4_321_987n });
  add("LSW-2: Convert's available is the whole balance; Max converts every unit — even a holding under the minimum",
    lstConvertEntry(token).availableRaw === 15_820_000_000n && assessLstAmount(lstConvertEntry(token), "", true).amountRaw === 15_820_000_000n &&
    lstMaxInput(lstConvertEntry(token)) === "15.82" && assessLstAmount(small, "", true).state === "ok" && assessLstAmount(small, "", true).amountRaw === 4_321_987n &&
    assessLstAmount(small, "0.004321987", false).state === "below_min" && lstMaxInput(small) === "0.004321987", lstMaxInput(small));
  add("LSW-2: Max on Add takes the spare SOL exactly — but is held to the minimum; editing the field after Max drops it",
    a("", true).amountRaw === 60_000_000_000n && lstMaxInput(addEntry) === "60" && a("59", false).amountRaw === 59_000_000_000n &&
    assessLstAmount(lstAddEntry(token, { lamports: 110_000_000n, priceUsd: 150 }), "", true).state === "below_min", "max");

  /* LSW-3 */
  const NOW = "2026-12-10T18:00:00.000Z";
  const addLeg = buildLstSwapLeg({ entry: addEntry, amountRaw: 12_500_000_000n, rowId: "mint-J1to", nowIso: NOW });
  const convLeg = buildLstSwapLeg({ entry: lstConvertEntry(token), amountRaw: 1_500_000_000n, rowId: "mint-J1to", nowIso: NOW });
  add("LSW-3: Add swaps SOL (the wrapped-SOL mint, as every SOL swap) for the token, exact-in, one leg, category lst_add",
    addLeg.inputAsset.mint === SOL && addLeg.outputAsset.mint === JITO && addLeg.outputAsset.symbol === "JitoSOL" && addLeg.inputAmountRaw === "12500000000" &&
    addLeg.inputAmountTokens === "12.5" && addLeg.inputAmountUsd === 1875 && addLeg.totalLegs === 1 && addLeg.suggestionCategory === "lst_add" &&
    addLeg.sourceAvailability === "wallet_transferable" && addLeg.generatedAt === NOW && addLeg.legId === `${addLeg.actionId}:0`, addLeg.actionId);
  add("LSW-3: Convert swaps the token for SOL, category lst_convert, priced at the token's own price",
    convLeg.inputAsset.mint === JITO && convLeg.outputAsset.mint === SOL && convLeg.inputAmountRaw === "1500000000" && convLeg.inputAmountUsd === 267 &&
    convLeg.suggestionCategory === "lst_convert" && convLeg.actionId !== addLeg.actionId, convLeg.actionId);

  /* LSW-4 */
  add("LSW-4: SOL ↔ each of the four LSTs is an approved pair in both directions",
    Object.values(SUPPORTED_LSTS).every((l) => classifySwapPair(SOL, l.mint) === "minor" && classifySwapPair(l.mint, SOL) === "minor"), "minor");
  add("LSW-4: nothing else opened — USDC → an LST, an LST → another LST, SOL → an unknown token stay unapproved",
    classifySwapPair(USDC, JITO) === "unresolved" && classifySwapPair(JITO, SUPPORTED_LSTS.msol.mint) === "unresolved" &&
    classifySwapPair(SOL, "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm") === "unresolved" && classifySwapPair(JITO, USDC) === "minor" /* the existing sell-to-USDC rule */, "narrow");
  add("LSW-4: the LST categories may be confirmed in-app and on a single route, like every swap",
    IN_APP_CONFIRM_CATEGORIES.includes("lst_add") && IN_APP_CONFIRM_CATEGORIES.includes("lst_convert") &&
    SINGLE_ROUTE_EXECUTION_CATEGORIES.includes("lst_add") && SINGLE_ROUTE_EXECUTION_CATEGORIES.includes("lst_convert") &&
    /"lst_add", "lst_convert"\]/.test(readFileSync(join(root, "server/swapQuote/httpHandler.ts"), "utf8")), "categories");

  /* LSW-5 */
  const staked = readFileSync(join(root, "components/PortfolioStakedAssets.tsx"), "utf8");
  const modal = readFileSync(join(root, "components/lst/LstSwapModal.tsx"), "utf8");
  const walkthrough = readFileSync(join(root, "pages/SwapWalkthroughPage.tsx"), "utf8");
  const portfolio = readFileSync(join(root, "components/RealWalletPortfolio.tsx"), "utf8");
  add("LSW-5: the rows' menu — Add (greyed, with why, without spare SOL) and Convert to SOL — opens the swap modal",
    /const lst = lstRowOf\(p\);/.test(staked) && /disabledReason: addBlockedReason \?\? lstAddUnavailableTooltip\(formatLstAmount\(lstAddNeededLamports\(add\)\)\)/.test(staked) && /label: LST_ROW_CONVERT_LABEL/.test(staked) &&
    /<LstSwapModal/.test(staked) && /walletSol=\{walletSolLamportsOf\(liquid\)\}/.test(portfolio), "rows");
  add("LSW-5: the modal — the amount first; then the swap's own comparison and the ordinary swap step, judged alone and started for the user",
    /useSwapQuoteComparison\(legs, \{ enabled: true, fetcher \}\)/.test(modal) && /<SwapExecutionSection/.test(modal) && /perLegApproval/.test(modal) && /autoStart/.test(modal) &&
    /buildLstSwapLeg\(/.test(modal) && !/signTransaction|sendTransaction|Keypair/.test(modal), "two steps");
  add("LSW-5: the walkthrough runs LST swaps in Demo Mode — it provides no pretend wallet for those states, so they never reach a real one",
    /initialReview=\{stakeRowWalkthroughReview\(stakeState\)\}\s*\/\/[^\n]*\n\s*demo\s*\/>/.test(walkthrough) && /demo=\{demo\}/.test(staked) && !/<PortfolioStakedAssets[^>]*demo/.test(portfolio), "demo");
  add("LSW-5: the copy",
    LST_ROW_ADD_LABEL === "Add" && LST_ROW_CONVERT_LABEL === "Convert to SOL" && lstSwapTitle("add", "JitoSOL") === "Add JitoSOL" &&
    lstSwapTitle("convert", "mSOL") === "Convert mSOL to SOL" && lstSwapDescription("add", "bSOL") === "Swap SOL from your wallet for bSOL." &&
    lstAvailableText("add", "60.0000", "JitoSOL") === "Available: 60.0000 SOL" && lstAvailableText("convert", "15.8200", "JitoSOL") === "Available: 15.8200 JitoSOL" &&
    lstBelowMinText("add", "0.0527", "JitoSOL", true) === "The minimum is 0.0527 SOL (about $3)." && lstBelowMinText("convert", "0.0500", "JupSOL", false) === "The minimum is 0.0500 JupSOL." && /0\.1 SOL stays in your wallet/.test(lstTooMuchText("add", "60.0000", "JitoSOL")) &&
    lstTooMuchText("convert", "1.0000", "mSOL") === "You have 1.0000 mSOL." && lstContinueLabel("convert") === "Convert" && lstAddUnavailableTooltip(formatLstAmount(lstAddNeededLamports({ priceUsd: 57 }))) === "You need at least 0.1527 SOL in your wallet to add. 0.1 SOL stays there for fees." &&
    !/\$/.test(lstAddUnavailableTooltip("0.1527")) &&
    LST_TOO_SMALL_HEADING === "This amount is too small to swap" && /more than 0\.5% of it/.test(LST_TOO_SMALL_BODY), "copy");
  add("LSW-5: a Min chip left of Max fills in the minimum, and is disabled when less than that is available",
    /className="lend-amount__max lend-amount__min"[^>]*disabled=\{locked \|\| !minUsable\}/.test(modal) && /setText\(lamportsToSolInput\(minRaw\)\)/.test(modal) &&
    modal.indexOf("lend-amount__min") < modal.indexOf("aria-label={lstMaxAccessibleName"), "min");
  add("LSW-5: Min and Max behave alike — each shows pressed until the field is edited or the other is pressed; both lock while a swap is prepared",
    /aria-pressed=\{minPicked\}/.test(modal) && /aria-pressed=\{maxPicked\}/.test(modal) &&
    /setMaxPicked\(false\);\s*setMinPicked\(true\);/.test(modal) && /setMaxPicked\(true\);\s*setMinPicked\(false\);/.test(modal) &&
    /setMaxPicked\(false\); setMinPicked\(false\);/.test(modal) && /disabled=\{locked \|\| !minUsable\}/.test(modal) && /disabled=\{locked\} onClick=\{pickMax\}/.test(modal), "alike");
  add("LSW-5: until the amount is usable the button stays Add / Convert, shown disabled in the lending screen's style",
    /review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true"/.test(modal) && /\{usable \? \(/.test(modal), "disabled");
  /* AMENDED 2026-12-16 (the owner, as Orca and Meteora): was "says why above the footer" (the banner sat under the amount
     field). Every banner now sits directly under the description, and there is exactly one. */
  /* AMENDED 2026-12-16 (SWAP_EXIT_COST_POLICY): the cost refusal is read through lstSwapRefusal (too small only when the
     network fee drove it; D16-4) — was blockingReasons.includes("estimated_cost_high") in the modal itself. */
  add("LSW-5: a refused route says why directly under the description — too costly for the amount in its own words — and the field opens again",
    /const refusal = lstSwapRefusal\(leg, assessment\);/.test(modal) && /refusal\?\.kind === "too_small" \? \{ heading: LST_TOO_SMALL_HEADING/.test(modal) && /\{notice && <InfoBanner title=\{notice\.heading\} description=\{notice\.body\} \/>\}/.test(modal) &&
    /lstSwapDescription\(entry\.kind, symbol\)\}<\/p>[\s\S]{0,400}\{notice && <InfoBanner/.test(modal) && (modal.match(/<InfoBanner/g) ?? []).length === 1 &&
    modal.indexOf("<InfoBanner") < modal.indexOf("lend-amount__control") &&
    /const locked = leg != null && notice == null;/.test(modal) && /setLeg\(null\); setNotice\(null\);/.test(modal), "notice");

  /* LSW-6 (2026-12-30): what the step reports, worked out as SwapExecutionSection does, from the real lifecycle. */
  const section = readFileSync(join(root, "components/swapExecution/SwapExecutionSection.tsx"), "utf8");
  const exitFooter = readFileSync(join(root, "components/lst/LstExitFooter.tsx"), "utf8");
  const report = (started: boolean, s: ExecutionState, relinking = false) => {
    const awaitingFirstPlan = started && s.plan == null && s.phase !== "failed", stepOpen = started && !awaitingFirstPlan;
    return { active: stepOpen, busy: swapStepBusy({ stepOpen, started, relinking }) };
  };
  for (const failure of ["plan_unavailable", "expired"] as const) {
    // The plan could not be prepared (Try Again), or its quote ran out (Refresh): the step is open on that ending.
    const failed = executionReducer(executionReducer(initialExecutionState, { type: "prepare" }), failure === "expired" ? { type: "expire" } : { type: "plan_failed" });
    const shown = report(true, failed), again = executionReducer(failed, { type: "prepare" }), during = report(true, again);
    add(`LSW-6: ${failure === "expired" ? "Refresh" : "Try Again"} — the failed plan is gone, so the step is closed until the next one arrives, and says that it is busy: the Add / Convert window and the exit card's review keep the swap (it was dropped, back on the first page, nothing retried)`,
      failed.phase === "failed" && failed.failure === failure && shown.active && !shown.busy && !swapStepLeft(true, shown)
      && again.phase === "preparing" && again.plan == null && !during.active && during.busy && !swapStepLeft(true, during), JSON.stringify({ failed: failed.phase, f: failed.failure, shown, again: again.phase, during }));
  }
  add("LSW-6: with the wallet link gone the step is left to reopen it, and that is busy too; Back, a step that was never open and a step that is gone are told apart",
    swapStepBusy({ stepOpen: false, started: false, relinking: true }) && !swapStepLeft(true, { active: false, busy: true })
    && !swapStepBusy({ stepOpen: false, started: false, relinking: false }) && swapStepLeft(true, { active: false, busy: false }) && swapStepLeft(true, { active: false }) && swapStepLeft(true, null)
    && !swapStepLeft(false, { active: false }) && !swapStepLeft(true, { active: true }) && !swapStepBusy({ stepOpen: true, started: true, relinking: false }), "told apart");
  add("LSW-6: the wiring — the step reports it, and both hosts ask swapStepLeft before they return to their first page",
    /const stepBusy = swapStepBusy\(\{ stepOpen, started, relinking: relinkingRef\.current \}\);/.test(section) && /\}, \[stepOpen, stepBusy, onStepChange, leaveStep, stepTitle, stepBack, waitsForUser\]\);/.test(section)
    && section.indexOf("const relinkingRef = useRef(false);") < section.indexOf("const stepBusy = ")
    && /else if \(swapStepLeft\(wasActiveRef\.current, s\)\) \{ wasActiveRef\.current = false; setLeg\(null\); \}/.test(modal)
    && /else if \(swapStepLeft\(reachedStepRef\.current, s\)\) \{ reachedStepRef\.current = false; setStepOpen\(false\); setRevealRunner\(false\); setStarted\(false\); \}/.test(exitFooter), "wiring");
  return checks;
}
