/**
 * dcaReview.fixtures — investment execution for the consolidated DCA (Ashot, 2026-12-07). Held here:
 *
 *   DRV-1   "Review" opens ONE review: a row per asset (SOL, BTC, ETH, USDC), each with its own action;
 *   DRV-2   insufficient USDC never blocks BTC or ETH — their actions stay usable while SOL and USDC wait for USDC;
 *   DRV-3   SOL is the in-app USDC → SOL swap for exactly the SOL amount, only while eligible USDC covers it;
 *   DRV-4   any order: a part done on its own is done, and the others are untouched;
 *   DRV-5   an in-app SOL purchase is not counted as available USDC before the wallet read shows it;
 *   DRV-6   the Safety Buffer is checked again on every read: no longer funded → the review is on hold, no swap offered;
 *   DRV-7   a finished period still has its review — everything done, nothing to press — and no card;
 *   DRV-8   the two overlays an open review gets (done ahead of the read; on hold);
 *   DRV-9   the wiring: the rail opens the review for the DCA card, acts from the LIVE rail, reuses the manual editor;
 *   DRV-10  the copy: plain, no urgency, no promise;
 *   DRV-11  a period the user has not acted on follows the plan as it is now (BTC added by hand, a new amount) — once
 *           SOL is bought or a BTC / ETH amount updated, its amounts are fixed;
 *   DRV-12  "Confirm BTC Buy" adds the part's amount and marks it done, once; Undo (icon only) takes exactly that back;
 *   DRV-13  "Buy USDC on Moonpay" goes straight to MoonPay; on the CARD done parts move to the bottom with a success
 *           check — the review keeps every asset in its place;
 *   DRV-14  "Investment completed" is shown the moment the last part is done — not on opening a finished period.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import { cancelManualBuy, confirmManualBuy, detectLegCompletions, markLegCompleted, markSolBoughtInApp, openContributionPeriod, contributionPeriodAt, pendingSwapSpendUsd, periodNeedsReopening, type ContributionPeriodRecord } from "../contributionSchedule";
import { buildDcaReview, dcaSolPurchaseFunded, DCA_SOL_PREPARING_LABEL, withDcaPartsDone, withDcaReviewPaused, DCA_SOL_ACTION_ID, DCA_PAUSED_BUFFER, DCA_PAUSED_OTHER, DCA_PAUSED_PRICES, type DcaReview } from "../dcaReview";
import { CONTRIBUTION_DCA_CARD_ID } from "../contributionSplitSuggestion";
import { GET_USDC_CARD_ID, computeDcaUsdcFunding } from "../dcaUsdcFunding";
import { DCA_REVIEW_LEG_DONE } from "../../state/approvedCopy";
import { getContributionPeriodRecord, recordSolBoughtInApp, resetContributionPeriodRecords, saveContributionPeriodRecord } from "../contributionPeriodStore";
import type { WalletPosition } from "../../wallet/walletPosition";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const manual = (sym: string, amount: number, price: number) => ({ id: `manual-${sym}`, source: "wallet", type: "token", symbol: sym, name: sym, amount: String(amount), uiAmount: amount, decimals: 8, priceUsd: price, valueUsd: amount * price, detection: "manual_entry" }) as unknown as WalletPosition;
const EXT = [manual("BTC", 2000 / 90000, 90000), manual("ETH", 2000 / 3000, 3000)];
const NOW = Date.parse("2026-12-07T10:00:00Z");

function rail(opts: { positions: WalletPosition[]; record?: ContributionPeriodRecord | null; scheduled?: boolean; external?: WalletPosition[] }) {
  return deriveRailSuggestions({
    positions: opts.positions, pricedAsOf: NOW, goal: DEMO_GOAL, dataMode: "demo_fixture", externalMeasurementPositions: opts.external ?? EXT,
    marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW,
    ...(opts.scheduled === false ? {} : { contributionSchedule: { nowMs: NOW, record: opts.record ?? null } }),
  });
}
const reviewOf = (r: ReturnType<typeof rail>): DcaReview | undefined => r.dcaReviewById?.[CONTRIBUTION_DCA_CARD_ID];
const legOf = (d: DcaReview | undefined, id: string) => d?.legs.find((l) => l.targetId === id);
const src = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const code = (path: string) => src(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

export function runDcaReviewFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  // $3,000 Safety Buffer. $100 above it: short for SOL ($102) and for the USDC part ($660).
  const short = rail({ positions: [sol(2200), usdc(3100)] });
  const d = reviewOf(short);
  const rec = short.contributionPeriod?.record ?? null;
  const solUsd = rec?.legs.find((l) => l.targetId === "sol")?.usd ?? 0;

  add("DRV-1: Review opens ONE consolidated review — a row per asset, in the card's order, each with its own action", (() => {
    if (!d) return false;
    const card = short.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID);
    const rows = card?.allocationRows ?? [];
    return card?.cta.label === "Review" && d.cardId === card.id && d.title === card.title &&
      // No total row and no next-contribution line (removed at Ashot's request, 2026-12-07).
      !("totalText" in d) && !("nextContributionText" in d) &&
      d.legs.map((l) => l.symbol).join(",") === "SOL,BTC,ETH,USDC" &&
      d.legs.map((l) => l.action?.kind).join(",") === "swap,confirm_buy,confirm_buy,buy_usdc" &&
      d.legs.map((l) => l.action?.label).join("|") === "Swap USDC for SOL|Record BTC Buy|Record ETH Buy|Buy USDC on Moonpay" &&
      // The same shares and amounts as the card, and they add up.
      d.legs.every((l, i) => l.shareText === rows[i]?.shareText && l.amountText === rows[i]?.amountText) &&
      d.legs.reduce((s, l) => s + Number(l.shareText.replace("%", "")), 0) === 100 &&
      // No "0 of 4 done" any more; the intro states the target and each part (Ashot, 2026-12-07).
      !("progressText" in d) && d.completed === false && d.paused === null &&
      // The review opens with the card's own sentence (2026-12-07).
      d.intro === card.description && d.intro === "Split your $1,000 monthly contribution as shown below to move your portfolio toward your target allocation." &&
      code("src/suggestions/dcaReview.ts").includes("const solNote = args.solLastFailed ? DCA_SOL_LAST_FAILED_NOTE : \"\";") &&
      DCA_REVIEW_LEG_DONE === "Allocated" &&
      !/progressText/.test(code("src/components/DcaReviewModal.tsx")) &&
      // A part that is done keeps its amount in the same colour as the rest.
      !/\.dca-review__leg--done \.dca-review__amount-usd/.test(readFileSync(join(process.cwd(), "src/styles/dashboard.css"), "utf8")) &&
      // Without a schedule (fixtures, review surfaces) the DCA card opens the same review.
      reviewOf(rail({ positions: [sol(2200), usdc(3100)], scheduled: false }))?.legs.length === 4;
  })(), "one review");

  add("DRV-2: insufficient USDC never blocks BTC or ETH — their actions stay usable while SOL and USDC wait for USDC", (() => {
    if (!d) return false;
    const btc = legOf(d, "btc"), eth = legOf(d, "eth"), s = legOf(d, "sol"), u = legOf(d, "usdc");
    // Not even with no USDC at all above the buffer.
    const noneRail = rail({ positions: [sol(2200), usdc(3000)] });
    const none = reviewOf(noneRail);
    return short.dcaUsdcFunding?.shortfallUsd === 662 &&
      btc?.state === "open" && btc.action?.disabledReason === undefined && eth?.state === "open" && eth.action?.disabledReason === undefined &&
      // SOL's button stays, disabled, and says what is missing; USDC opens Get USDC.
      s?.state === "needs_usdc" && s.action?.kind === "swap" && s.action.disabledReason === "Add $2 of USDC to your wallet to buy SOL." &&
      u?.state === "needs_usdc" && u.action?.kind === "buy_usdc" && u.action.href === "https://www.moonpay.com/buy/usdc" && u.action.disabledReason === undefined &&
      short.contributionReviewById[GET_USDC_CARD_ID] != null &&
      // The banner (2026-12-07): "Add 662 USDC to Continue" — what is needed and what is there, the buffer left out.
      d.fundingNotice?.title === "Add 662 USDC to Continue" &&
      /^You need [\d,.]+ USDC and have [\d,.]+ available, excluding your Safety Buffer\.$/.test(d.fundingNotice.description) &&
      // While it shows, the plan sentence under it is hidden.
      /\{!review\.fundingNotice && \(\s*<section className="review-modal__section" aria-label="Why this fits your plan">/.test(code("src/components/DcaReviewModal.tsx")) &&
      legOf(none, "btc")?.action?.disabledReason === undefined && legOf(none, "eth")?.action?.disabledReason === undefined &&
      // (A fresh split for that wallet: all of its SOL amount is missing.)
      noneRail.dcaUsdcFunding?.availableEligibleUsd === 0 && (noneRail.dcaUsdcFunding?.solUsd ?? 0) > 0 &&
      legOf(none, "sol")?.action?.disabledReason === "Add $" + String(noneRail.dcaUsdcFunding?.solUsd) + " of USDC to your wallet to buy SOL.";
  })(), "BTC / ETH free");

  // Exactly the SOL amount above the buffer: SOL can be bought; the USDC part still waits.
  const solFunded = rail({ positions: [sol(2200), usdc(3000 + solUsd)], record: rec });
  add("DRV-3: SOL is the in-app USDC → SOL swap for exactly the SOL amount — only while the wallet's eligible USDC covers it", (() => {
    const action = solFunded.swapActionById?.[DCA_SOL_ACTION_ID];
    const leg = action?.status === "ready" ? action.legs[0] : null;
    const review = solFunded.contributionReviewById[DCA_SOL_ACTION_ID];
    return solUsd === 102 && legOf(reviewOf(solFunded), "sol")?.state === "open" && legOf(reviewOf(solFunded), "sol")?.action?.disabledReason === undefined &&
      leg != null && action?.status === "ready" && action.legs.length === 1 && leg.inputAsset.mint === USDC && leg.outputAsset.symbol === "SOL" &&
      leg.inputAmountRaw === "102000000" && leg.suggestionCategory === "dca" &&
      review?.title === "Buy SOL" && /Only USDC above your Safety Buffer is used\./.test(review.whySection.body) &&
      // The DCA card itself carries no swap; and when the wallet is short there is none to open at all.
      solFunded.swapActionById?.[CONTRIBUTION_DCA_CARD_ID] === undefined &&
      short.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && short.contributionReviewById[DCA_SOL_ACTION_ID] === undefined &&
      // The USDC part does not have to be covered for SOL to be bought.
      solFunded.dcaUsdcFunding?.shortfallUsd === 660 && legOf(reviewOf(solFunded), "usdc")?.state === "needs_usdc" &&
      dcaSolPurchaseFunded(computeDcaUsdcFunding({ legs: [{ targetId: "sol", usd: 200, open: true }, { targetId: "usdc", usd: 150, open: true }], usdcAboveBufferUsd: 200 })) === true &&
      dcaSolPurchaseFunded(computeDcaUsdcFunding({ legs: [{ targetId: "sol", usd: 200, open: true }], usdcAboveBufferUsd: 199.98 })) === false &&
      dcaSolPurchaseFunded(null) === false;
  })(), "SOL swap");

  add("DRV-4: any order — BTC first while USDC is short, or SOL first: the part done is done, the others are untouched", (() => {
    if (!rec) return false;
    const btcFirst = rail({ positions: [sol(2200), usdc(3100)], record: rec, external: [manual("BTC", 2000 / 90000 + 0.002, 90000), EXT[1]] });
    const b = reviewOf(btcFirst);
    const ethFirst = rail({ positions: [sol(2200), usdc(3100)], record: rec, external: [EXT[0], manual("ETH", 2000 / 3000 + 0.05, 3000)] });
    const e = reviewOf(ethFirst);
    return legOf(b, "btc")?.state === "done" && legOf(b, "btc")?.action === null &&
      legOf(b, "eth")?.state === "open" && legOf(b, "sol")?.state === "needs_usdc" && legOf(b, "usdc")?.state === "needs_usdc" &&
      btcFirst.contributionPeriod?.record?.legs.find((l) => l.targetId === "btc")?.completedBy === "manual_entry" &&
      b?.fundingNotice != null && !/BTC|ETH/.test(b.fundingNotice.description) &&
      legOf(e, "eth")?.state === "done" && legOf(e, "btc")?.state === "open" &&
      // The DCA card still shows, with the done part marked.
      btcFirst.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID)?.allocationRows?.find((r) => r.symbol === "BTC")?.done === true;
  })(), "any order");

  add("DRV-5: an in-app SOL purchase is done at once — and its USDC is not counted as available before the wallet read shows it", (() => {
    const before = solFunded.contributionPeriod?.record;
    const raw = solFunded.dcaWalletUsdcRaw;
    if (!before || !raw) return false;
    const bought = markSolBoughtInApp(before, { walletUsdcRawBefore: raw, nowMs: NOW });
    // The read the swap was made from, again (the refresh has not arrived).
    const stale = rail({ positions: [sol(2200), usdc(3000 + solUsd)], record: bought });
    // The refreshed read: the USDC is gone, the SOL is there.
    const fresh = rail({ positions: [sol(2200 + solUsd), usdc(3000)], record: stale.contributionPeriod?.record ?? null });
    // Record level: a purchase bigger than the USDC part must not make that part "arrive" out of the money just spent.
    const period = contributionPeriodAt("monthly", NOW)!;
    const r0 = openContributionPeriod({ period, contributionUsd: 550, legs: [{ targetId: "sol", usd: 400 }, { targetId: "usdc", usd: 150 }], baseline: { walletUsdcRaw: "3400000000", manualBtc: null, manualEth: null }, nowMs: NOW });
    const r1 = markSolBoughtInApp(r0, { walletUsdcRawBefore: "3400000000", nowMs: NOW });
    const same = detectLegCompletions(r1, { walletUsdcRaw: "3400000000", manualBtc: null, manualEth: null }, NOW);
    const settled = detectLegCompletions(r1, { walletUsdcRaw: "3000000000", manualBtc: null, manualEth: null }, NOW);
    const arrived = detectLegCompletions(settled, { walletUsdcRaw: "3150000000", manualBtc: null, manualEth: null }, NOW);
    return bought.legs.find((l) => l.targetId === "sol")?.completedBy === "in_app_swap" && pendingSwapSpendUsd(bought) === 102 &&
      markSolBoughtInApp(bought, { walletUsdcRawBefore: raw, nowMs: NOW }) === bought &&
      legOf(reviewOf(stale), "sol")?.state === "done" && stale.dcaUsdcFunding?.availableEligibleUsd === 0 && stale.dcaUsdcFunding.shortfallUsd === 660 &&
      stale.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && pendingSwapSpendUsd(stale.contributionPeriod?.record) === 102 &&
      legOf(reviewOf(fresh), "sol")?.state === "done" && fresh.dcaUsdcFunding?.shortfallUsd === 660 && pendingSwapSpendUsd(fresh.contributionPeriod?.record) === 0 &&
      /^You need 660 USDC /.test(reviewOf(fresh)?.fundingNotice?.description ?? "") &&
      same === r1 && pendingSwapSpendUsd(same) === 400 && same.legs.find((l) => l.targetId === "usdc")?.completedAtMs == null &&
      pendingSwapSpendUsd(settled) === 0 && settled.baseline.walletUsdcRaw === "3000000000" && settled.legs.find((l) => l.targetId === "usdc")?.completedAtMs == null &&
      arrived.legs.find((l) => l.targetId === "usdc")?.completedBy === "usdc_arrived";
  })(), "no double count");

  add("DRV-6: the Safety Buffer is checked again on every read — no longer fully funded → the review is on hold and no swap is offered", (() => {
    if (!rec) return false;
    const dropped = rail({ positions: [sol(2200), usdc(2500)], record: rec });
    const p = reviewOf(dropped);
    return !dropped.cards.some((c) => c.id === CONTRIBUTION_DCA_CARD_ID) && dropped.contributionPeriod?.blockers.includes("safety_buffer_not_fully_funded") === true &&
      p?.paused?.title === DCA_PAUSED_BUFFER.title && p.fundingNotice === null && p.completed === false &&
      p.legs.every((l) => l.action != null && l.action.disabledReason === DCA_PAUSED_BUFFER.title) &&
      dropped.swapActionById?.[DCA_SOL_ACTION_ID] === undefined && dropped.contributionReviewById[DCA_SOL_ACTION_ID] === undefined &&
      // The period's amounts are kept for when the buffer is covered again.
      dropped.contributionPeriod?.record?.legs.length === 4 &&
      reviewOf(rail({ positions: [sol(2200), usdc(3100)], record: dropped.contributionPeriod?.record ?? null }))?.paused === null;
  })(), "buffer re-check");

  const pricesMissing = (() => {
    if (!rec || !d) return "no record";
    const bare = (p: WalletPosition) => ({ ...p, priceUsd: undefined, valueUsd: undefined }) as WalletPosition;
    const noUsdcPrice = rail({ positions: [sol(2200), bare(usdc(3100))], record: rec }), p = reviewOf(noUsdcPrice);
    // No price at all: the app asks nothing about the period, and the rail says why.
    const none = deriveRailSuggestions({ positions: [sol(2200), usdc(3100)].map(bare), goal: DEMO_GOAL, dataMode: "real_wallet" });
    const held = withDcaReviewPaused(d, "prices"), modal = code("src/components/DcaReviewModal.tsx"), host = code("src/components/RealWalletSuggestionsRail.tsx"), hook = code("src/suggestions/useRailSuggestions.ts");
    const got = {
      says: p?.paused?.description === "We couldn\u2019t load some prices. You can continue once they load." && p.paused.title === "This contribution is on hold" && p.paused.refresh === true,
      withheld: p?.legs.every((l) => l.action == null || l.action.disabledReason === DCA_PAUSED_PRICES.title) === true && noUsdcPrice.swapActionById?.[DCA_SOL_ACTION_ID] === undefined,
      kept: noUsdcPrice.contributionPeriod?.record?.legs.length === 4,
      missing: none.pricesMissing === true && reviewOf(none) === undefined && short.pricesMissing === undefined,
      overlay: held.paused === DCA_PAUSED_PRICES && held.legs.every((l) => l.action?.disabledReason === DCA_PAUSED_PRICES.title),
      others: !("refresh" in DCA_PAUSED_BUFFER) && !("refresh" in DCA_PAUSED_OTHER),
      wired: modal.includes("canRefresh && onRefresh") && host.includes("onRefresh={refreshWallet}") && host.includes("refreshWallet = requestWalletPortfolioRefresh") && host.includes("rail.pricesMissing === true") && (hook.match(/pricesMissing \? \{ pricesMissing \}/g) ?? []).length === 2,
    };
    return Object.values(got).every(Boolean) || JSON.stringify(got);
  })();
  add("DRV-6b: prices that did not load are not a portfolio that changed — the review says so and offers Refresh; a real shortfall still says \"Top up\"", pricesMissing === true, String(pricesMissing));

  add("DRV-7: a finished period keeps its review — every part done, nothing to press — and shows no card", (() => {
    if (!rec) return false;
    const done = (["sol", "btc", "eth", "usdc"] as const).reduce((r, id) => markLegCompleted(r, id, id === "sol" ? "in_app_swap" : id === "usdc" ? "usdc_arrived" : "manual_entry", NOW), rec);
    const after = rail({ positions: [sol(2302), usdc(3660)], record: done });
    const f = reviewOf(after);
    return !after.cards.some((c) => c.type === "dca_buy" || c.id === GET_USDC_CARD_ID) && f != null && f.completed === true && f.paused === null &&
      f.legs.every((l) => l.state === "done" && l.action === null) && f.fundingNotice === null &&
      // The USDC row says nothing under its amount, done or not ("let's remove 'Keep $132 in USDC in your wallet.'", 2026-12-29).
      legOf(f, "usdc")?.note === "" && legOf(d, "usdc")?.note === "" &&
      // No schedule, no record: nothing to review once the card is gone.
      reviewOf(rail({ positions: [sol(2200), usdc(2500)], scheduled: false })) === undefined;
  })(), "finished");

  add("DRV-8: an open review can show a part done ahead of the next read, and can be put on hold — a finished one is left alone", (() => {
    if (!d) return false;
    const ahead = withDcaPartsDone(d, ["sol"]);
    const paused = withDcaReviewPaused(d, "other");
    const all = withDcaPartsDone(d, ["sol", "btc", "eth", "usdc"]);
    return legOf(ahead, "sol")?.state === "done" && legOf(ahead, "sol")?.action === null &&
      legOf(ahead, "btc")?.action?.kind === "confirm_buy" && withDcaPartsDone(ahead, ["sol"]) === ahead &&
      paused.paused?.title === DCA_PAUSED_OTHER.title && paused.legs.every((l) => l.action?.disabledReason === DCA_PAUSED_OTHER.title) && paused.fundingNotice === null &&
      all.completed === true && withDcaReviewPaused(all, "other") === all &&
      // The builder itself: no legs → no review; unknown funding → SOL and USDC wait, BTC stays usable.
      buildDcaReview({ cardId: "x", contributionUsd: 0, legs: [], funding: null, solSwapReady: false, prices: {} }) === null &&
      (() => {
        const unknown = buildDcaReview({ cardId: "x", contributionUsd: 500, legs: [{ targetId: "sol", usd: 200, open: true }, { targetId: "btc", usd: 150, open: true }, { targetId: "usdc", usd: 150, open: true }], funding: null, solSwapReady: false, prices: {} });
        return legOf(unknown ?? undefined, "sol")?.action?.disabledReason != null && legOf(unknown ?? undefined, "usdc")?.action?.disabledReason != null &&
          legOf(unknown ?? undefined, "btc")?.action?.disabledReason === undefined && unknown?.fundingNotice === null;
      })();
  })(), "overlays");

  add("DRV-9: wiring — the rail opens the review for the DCA card, acts from the LIVE rail, reuses the manual editor and the swap review", (() => {
    const rl = code("src/components/RealWalletSuggestionsRail.tsx");
    const hook = code("src/suggestions/useRailSuggestions.ts");
    const modal = code("src/components/DcaReviewModal.tsx");
    resetContributionPeriodRecords();
    const stored = (() => {
      if (!rec) return false;
      saveContributionPeriodRecord("wallet-a", rec);
      recordSolBoughtInApp("wallet-a", "3102000000", undefined, NOW);
      recordSolBoughtInApp(null, "3102000000", undefined, NOW);
      const a = getContributionPeriodRecord("wallet-a");
      const ok = a?.legs.find((l) => l.targetId === "sol")?.completedBy === "in_app_swap" && pendingSwapSpendUsd(a) === 102 &&
        getContributionPeriodRecord("wallet-b") === null && getContributionPeriodRecord(null) === null;
      resetContributionPeriodRecords();
      return ok && getContributionPeriodRecord("wallet-a") === null;
    })();
    return stored &&
      // Opened for the DCA card, before any other review is looked for.
      /const dcaReview = rail\.dcaReviewById\?\.\[card\.id\];\s*if \(dcaReview\) \{\s*setOpened\(\{ id: card\.id, card, dcaReview \}\);\s*return;/.test(rl) &&
      // The review on screen is the rail's CURRENT one; each action reads the rail as it is now.
      /const liveDcaReview = opened\?\.dcaReview \? rail\?\.dcaReviewById\?\.\[opened\.id\] : undefined;/.test(rl) &&
      /const actionId = target === "sol" \? DCA_SOL_ACTION_ID : DCA_GOLD_ACTION_ID;\s*const review = rail\.contributionReviewById\[actionId\];\s*const swapAction = rail\.swapActionById\?\.\[actionId\];\s*if \(!review \|\| swapAction\?\.status !== "ready"\) return;/.test(rl) &&
      // Get USDC is no longer a step inside the DCA review: its row is a link to MoonPay (2026-12-07).
      !/GET_USDC_CARD_ID|kind: "get_usdc"/.test(rl) &&
      // BTC / ETH: the EXISTING editor and the existing store — nothing new records an amount.
      /<AddManualAssetModal chain=\{dcaStep\.chain\} initialAmount=\{manualAmounts\[dcaStep\.chain\]\} onConfirm=\{confirmDcaManualAmount\} onCancel=\{closeDcaStep\} \/>/.test(rl) &&
      /if \(isClearingAmount\(amount\)\) clearManualAmount\(dcaStep\.chain\);\s*else setManualAmount\(dcaStep\.chain, amount\);/.test(rl) &&
      // The SOL purchase is recorded on the rail's period AS IT IS REPORTED (sent, then landed) — done at once when it
      // lands; the wallet is read again when the step closes back to the review.
      /if \(progress === "sent"\) recordSolSwapSent\(dcaStep\.periodScope, dcaStep\.walletUsdcRaw, spentUsd\);[^]*?if \(progress === "landed"\) \{\s*recordSolBoughtInApp\(dcaStep\.periodScope, dcaStep\.walletUsdcRaw, spentUsd\);\s*setDcaDoneAhead\(/.test(rl) &&
      /if \(\(dcaStep\?\.kind === "sol" \|\| dcaStep\?\.kind === "paxg"\) && progress != null\) requestWalletPortfolioRefresh\(\);/.test(rl) &&
      /onClose=\{closeDcaStep\}/.test(rl) && // AMENDED 2026-12-08: the review also carries Discard Plan / Skip Remaining (occasional contributions only — OCC-13).
      // MERGED 2026-12-29 (gold + main's SOL fixes): the plan's review is busy for PAXG (gold) AND for SOL (main: the wallet is
      // asked, or a sent purchase is still followed), in either order; and the plan cannot be ended while the wallet is asked.
      /<DcaReviewModal review=\{shownDcaReview\} busyTargetId=\{dcaBusy \?\? \((?=[^{}\n]*goldBuyAsked \|\| topUpUnsettled \? "paxg" : )(?=[^{}\n]*solBuyAsked \|\| solBuyStands \? "sol" : )[^{}\n]*\)\} onLegAction=\{onDcaLegAction\} onLegUndo=\{onDcaLegUndo\} onCancelInvestment=\{solBuyAsked [^{}\n]*\? undefined : onCancelInvestment\} cancelDisabled=\{!rail\?\.dcaPeriodScope\} onRefresh=\{refreshWallet\} refreshing=\{rail\?\.loading === true\} instant=\{dcaStepSeenRef\.current\} justEndedTargetId=\{dcaJustEnded\} onClose=\{close\} \/>/.test(rl) && (rl.match(/setDcaJustEnded\((?:"paxg"|"sol"|chain)\);/g) ?? []).length === 6 && /justEndedTargetId === leg\.targetId \? " dca-review__warning--new" : ""/.test(modal) && /justEndedTargetId === leg\.targetId \? " dca-review__check--new" : ""/.test(modal) && /\.dca-review__check--new,\s*\.dca-review__check--new::after \{\s*animation: none;/.test(code("src/styles/dashboard.css")) &&
      // "Confirm BTC Buy": recorded first, then the holding raised; Cancel takes the same amount back off (2026-12-07).
      /recordManualBuyConfirmed\(rail\.dcaPeriodScope, chain, \{ addAmount: leg\.confirm\.addAmount, newTotal, valueUsd: leg\.confirm\.valueUsd \}\);\s*setManualAmount\(chain, newTotal\);/.test(rl) &&
      /recordManualBuyCancelled\(rail\.dcaPeriodScope, chain, restored\);\s*if \(restored\) setManualAmount\(chain, restored\); else clearManualAmount\(chain\);/.test(rl) &&
      // "Buy USDC on Moonpay" is a link, straight to MoonPay in a new tab.
      /href=\{leg\.action\.href\} target="_blank" rel="noopener noreferrer"/.test(modal) &&
      // A SOL purchase being confirmed: the SECONDARY button with the swap's spinner and the word "Pending".
      /if \(leg\.state === "confirming"\) \{\s*return \(\s*<span className="swap-confirm__approve-wrap">\s*<button type="button" className="dca-review__button dca-review__button--busy"[\s\S]{0,360}?preventDefault\(\)\}>\s*<span className="swap-confirm__spinner" aria-hidden="true" \/>\s*<span>\{DCA_SOL_PENDING_LABEL\}<\/span>\s*<\/button>[\s\S]{0,120}?\{!leg\.note && <span className="swap-confirm__approve-tip" role="tooltip"[^>]*>\{leg\.action\.disabledReason\}/.test(modal) &&
      // Getting Review Swap ready: the same secondary button, the spinner and "Preparing Swap" (2026-12-07).
      DCA_SOL_PREPARING_LABEL === "Preparing Swap" &&
      /if \(busyTargetId === leg\.targetId\) \{\s*return \(\s*<button type="button" className="dca-review__button dca-review__button--busy"[\s\S]{0,200}?preventDefault\(\)\}>\s*<span className="swap-confirm__spinner" aria-hidden="true" \/>\s*<span role="status" aria-live="polite">\{DCA_SOL_PREPARING_LABEL\}<\/span>/.test(modal) &&
      !/review-modal__primary-action--busy/.test(modal) &&
      // Undo is icon only: the undo-2 icon, an accessible name, and "Undo" in a tooltip.
      /<ButtonIcon src=\{undoUrl\} size=\{16\} \/>/.test(modal) && /aria-label=\{`\$\{leg\.undo\.label\} \$\{leg\.symbol\} \$\{leg\.undo\.addAmount == null \? "skip" : "buy"\}`\}/.test(modal) &&
      /role="tooltip" id=\{`\$\{tipBase\}-\$\{leg\.targetId\}-undo`\}>\{leg\.undo\.label\}<\/span>/.test(modal) &&
      // The hook lifts the review with the cards, and keeps the period only on a settled, priced read of a connected wallet.
      /\.\.\.\(dcaReviewById \? \{ dcaReviewById \} : \{\}\)/.test(hook) &&
      /const scheduleOn = contributionScope != null && !loading && pricedAsOf != null && positions\.length > 0/.test(hook) && /const contributionSchedule = scheduleOn\n/.test(hook) &&
      // The review itself executes nothing: a disabled action stays, with its reason; the rest only call back.
      /aria-disabled="true" aria-describedby=\{tipId\}/.test(modal) && /onClick=\{\(\) => \{ onLegAction\(leg\); keepFocusInDialog\(\); \}\}/.test(modal) &&
      !/signTransaction|sendTransaction|useWallet\(|fetch\(/.test(modal);
  })(), "wiring");

  add("DRV-10: the copy — plain, no urgency, no promise, and nothing suggests selling what the user holds to fund it", (() => {
    const all = [short, solFunded, rail({ positions: [sol(2200), usdc(2500)], record: rec })].flatMap((r) => {
      const v = reviewOf(r);
      const solReview = r.contributionReviewById[DCA_SOL_ACTION_ID];
      return v ? [v.title, v.intro, v.fundingNotice?.title ?? "", v.fundingNotice?.description ?? "", v.paused?.title ?? "", v.paused?.description ?? "",
        ...v.legs.flatMap((l) => [l.note, l.action?.label ?? "", l.action?.disabledReason ?? ""]), solReview?.whySection.body ?? ""] : [];
    }).join(" ");
    return all.length > 200 && !/guarantee|risk-free|hurry|don’t miss|act now|best price|\bsell\b|convert your/i.test(all) && !/!/.test(all);
  })(), "copy");

  add("DRV-11: a period not yet acted on follows the plan as it is now — BTC added by hand joins THIS period; once acted on, the amounts are fixed", (() => {
    // A wallet on its target, so the DCA shows with or without hand-added assets. Opened with SOL and USDC only.
    const W = [sol(5400), usdc(3100)];
    const B = manual("BTC", 300 / 90000, 90000);
    const E = manual("ETH", 300 / 3000, 3000);
    const solo = rail({ positions: W, external: [] });
    const r0 = solo.contributionPeriod?.record;
    if (!r0) return false;
    const ids = (r: ContributionPeriodRecord | null | undefined) => (r?.legs ?? []).map((l) => l.targetId).sort().join(",");
    // BTC added by hand afterwards: the same period, split again — BTC has a row and an action now.
    const withBtc = rail({ positions: W, external: [B], record: r0 });
    const r1 = withBtc.contributionPeriod?.record;
    // Read again with the new record: nothing is split a second time (no loop, no new amounts).
    const again = rail({ positions: W, external: [B], record: r1 ?? null });
    // SOL bought in the app, THEN ETH added: the period's amounts stay as they are; ETH joins next period.
    const acted = r1 ? markSolBoughtInApp(r1, { walletUsdcRawBefore: "3100000000", nowMs: NOW }) : null;
    const afterActing = rail({ positions: W, external: [B, E], record: acted });
    // A new contribution amount, before anything is done: this period follows it.
    const bigger = deriveRailSuggestions({
      positions: W, pricedAsOf: NOW, goal: { ...DEMO_GOAL, monthly_saving_goal: 2000 }, dataMode: "demo_fixture", externalMeasurementPositions: [],
      marketConditionsCacheInput: buildDemoMarketCacheInput(NOW), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: NOW,
      contributionSchedule: { nowMs: NOW, record: r0 },
    });
    const sum = (r: ContributionPeriodRecord | null | undefined) => (r?.legs ?? []).reduce((t, l) => t + l.usd, 0);
    return ids(r0) === "sol,usdc" && r0.openedFor?.eligibleGrowthIds.join(",") === "sol" &&
      r1 != null && r1.periodId === r0.periodId && ids(r1) === "btc,sol,usdc" && sum(r1) === 1000 && withBtc.contributionPeriod?.changed === true &&
      legOf(reviewOf(withBtc), "btc")?.action?.kind === "confirm_buy" &&
      again.contributionPeriod?.changed === false && ids(again.contributionPeriod?.record) === "btc,sol,usdc" &&
      ids(afterActing.contributionPeriod?.record) === "btc,sol,usdc" && legOf(reviewOf(afterActing), "eth") === undefined &&
      bigger.contributionPeriod?.record?.contributionUsd === 2000 && sum(bigger.contributionPeriod?.record) === 2000 &&
      // The rule itself: only the user's own actions fix a period; USDC read as held does not; an old record is never re-opened.
      periodNeedsReopening(r0, { eligibleGrowthIds: ["sol", "btc"], contributionUsd: 1000 }) === true &&
      periodNeedsReopening(r0, { eligibleGrowthIds: ["sol"], contributionUsd: 1000 }) === false &&
      periodNeedsReopening(markLegCompleted(r0, "usdc", "usdc_arrived", NOW), { eligibleGrowthIds: ["sol", "btc"], contributionUsd: 1000 }) === true &&
      periodNeedsReopening(markLegCompleted(r0, "sol", "in_app_swap", NOW), { eligibleGrowthIds: ["sol", "btc"], contributionUsd: 1000 }) === false &&
      (() => { const { openedFor: _dropped, ...old } = r0; return periodNeedsReopening(old as ContributionPeriodRecord, { eligibleGrowthIds: ["sol", "btc"], contributionUsd: 1000 }) === false; })();
  })(), "re-open rule");

  add("DRV-12: Confirm BTC Buy adds the part's amount and marks it done, once — and Cancel takes exactly that back", (() => {
    // BTC added by hand ($300 at $90,000), a period opened, then the button.
    const opened = rail({ positions: [sol(2200), usdc(3100)], record: null });
    const r0 = opened.contributionPeriod?.record ?? null;
    const btcRow = reviewOf(opened)?.legs.find((l) => l.targetId === "btc");
    if (!r0 || !btcRow?.confirm) return false;
    const before = 2000 / 90000;
    const newTotal = String(Number((before + Number(btcRow.confirm.addAmount)).toFixed(8)));
    const confirmed = confirmManualBuy(r0, "btc", { addAmount: btcRow.confirm.addAmount, newTotal, valueUsd: btcRow.confirm.valueUsd, nowMs: NOW });
    const btcLeg = confirmed.legs.find((l) => l.targetId === "btc");
    // The wallet as it is after the button: the holding raised by exactly that amount.
    const after = rail({ positions: [sol(2200), usdc(3100)], record: confirmed, external: [manual("BTC", Number(newTotal), 90000), EXT[1]] });
    const doneRow = reviewOf(after)?.legs.find((l) => l.targetId === "btc");
    // Cancel: the holding back where it was, the part to do again, nothing recorded for it.
    const cancelled = cancelManualBuy(after.contributionPeriod?.record ?? confirmed, "btc", String(before));
    const back = rail({ positions: [sol(2200), usdc(3100)], record: cancelled, external: EXT });
    const backRow = reviewOf(back)?.legs.find((l) => l.targetId === "btc");
    return btcRow.action?.kind === "confirm_buy" && btcRow.action.label === "Record BTC Buy" && btcRow.confirm.valueUsd === r0.legs.find((l) => l.targetId === "btc")?.usd &&
      Math.abs(Number(btcRow.confirm.addAmount) * 90000 - btcRow.confirm.valueUsd) < 0.01 &&
      btcLeg?.completedBy === "manual_entry" && btcLeg.executedUsd === btcRow.confirm.valueUsd && btcLeg.addedAmount === btcRow.confirm.addAmount &&
      confirmed.baseline.manualBtc === newTotal && confirmed.status === "partially_completed" &&
      // Once only: pressing again changes nothing.
      confirmManualBuy(confirmed, "btc", { addAmount: "1", newTotal: "9", valueUsd: 1, nowMs: NOW + 1 }) === confirmed &&
      // On the next read it stays done — the raised holding is not taken for a second purchase.
      after.contributionPeriod?.changed === false && doneRow?.state === "done" && doneRow.undo?.label === "Undo" && doneRow.undo.addAmount === btcRow.confirm.addAmount &&
      doneRow.note === "" &&
      cancelled.legs.find((l) => l.targetId === "btc")?.completedAtMs === null && cancelled.legs.find((l) => l.targetId === "btc")?.executedUsd === null &&
      cancelled.legs.find((l) => l.targetId === "btc")?.addedAmount === null && cancelled.baseline.manualBtc === String(before) && cancelled.status === "pending" &&
      backRow?.state === "open" && backRow.action?.kind === "confirm_buy" && back.contributionPeriod?.changed === false &&
      // Only a part this button completed can be cancelled; a plain hand edit cannot.
      cancelManualBuy(markLegCompleted(r0, "btc", "manual_entry", NOW), "btc", "0") !== null &&
      cancelManualBuy(markLegCompleted(r0, "btc", "manual_entry", NOW), "btc", "0").legs.find((l) => l.targetId === "btc")?.completedAtMs === NOW &&
      // With no price there is no amount to work out: the hand-entry editor opens instead.
      buildDcaReview({ cardId: "x", contributionUsd: 300, legs: [{ targetId: "btc", usd: 300, open: true }], funding: null, solSwapReady: false, prices: {} })?.legs[0].action?.kind === "manual_entry";
  })(), "confirm + cancel");

  add("DRV-13: Buy USDC on Moonpay goes straight to MoonPay; on the card done parts move to the bottom with a success check — the review keeps its order", (() => {
    const usdcRow = d?.legs.find((l) => l.targetId === "usdc");
    // BTC done, the rest still to do: BTC goes last on the card, and stays in its place in the review.
    const r0 = short.contributionPeriod?.record ?? null;
    const btcDone = r0 ? rail({ positions: [sol(2200), usdc(3100)], record: r0, external: [manual("BTC", 2000 / 90000 + 0.002, 90000), EXT[1]] }) : null;
    const order = (btcDone ? reviewOf(btcDone)?.legs ?? [] : []).map((l) => l.targetId).join(",");
    const cardRows = btcDone?.cards.find((c) => c.id === CONTRIBUTION_DCA_CARD_ID)?.allocationRows ?? [];
    const card = code("src/components/SuggestionCard.tsx");
    const modal = code("src/components/DcaReviewModal.tsx");
    return usdcRow?.action?.kind === "buy_usdc" && usdcRow.action.label === "Buy USDC on Moonpay" && usdcRow.action.href === "https://www.moonpay.com/buy/usdc" &&
      order === "sol,btc,eth,usdc" && cardRows.map((r) => r.symbol).join(",") === "SOL,ETH,USDC,BTC" && cardRows[3].done === true &&
      // The card (2026-12-07): amount, then "Remaining" or a success-colour check + "Completed"; no % on the card.
      cardRows[3].statusText === "Completed" && cardRows[0].statusText === "Remaining" &&
      /\{row\.done && <ButtonIcon src=\{circleCheckUrl\} size=\{16\} \/>\}\s*\{row\.statusText\}/.test(card) && !/\{row\.shareText\}/.test(card) &&
      /\.suggestion-card__allocation-status--done > :first-child \{[^}]*color: var\(--color-feedback-success-background-solid\);/.test(readFileSync(join(process.cwd(), "src/styles/dashboard.css"), "utf8")) &&
      !/· Done/.test(card) && /<ButtonIcon src=\{externalLinkUrl\} \/>/.test(modal);
  })(), "Moonpay + order");

  add("DRV-14: no snackbar when the investment completes (removed 2026-12-07) — the completed card says it", (() => {
    const rl = code("src/components/RealWalletSuggestionsRail.tsx");
    return !/DCA_INVESTMENT_COMPLETED_TOAST|dcaToast|dcaCompleted/.test(rl) &&
      !/DCA_INVESTMENT_COMPLETED_TOAST/.test(readFileSync(join(process.cwd(), "src/state/approvedCopy.ts"), "utf8"));
  })(), "no snackbar");

  add("DRV-15: Swap USDC for SOL spins until Review Swap is ready, then opens straight on it; Back and Cancel return to the DCA review; no other swap review skips its page", (() => {
    const rl = code("src/components/RealWalletSuggestionsRail.tsx");
    const m = code("src/components/SuggestionReviewModal.tsx");
    const css = readFileSync(join(process.cwd(), "src/styles/dashboard.css"), "utf8");
    return (rl.match(/swapStartsAtConfirm/g) ?? []).length === 1 &&
      /swapQuoteFetcher=\{dcaStep\.swapQuoteFetcher\}\s*swapStartsAtConfirm\s*onSwapStartShown=\{\(\) => setDcaBusy\(null\)\}/.test(rl) &&
      // While it loads: the DCA review stays, its button busy; the swap review is mounted hidden, never shown empty.
      /\(dcaStep == null \|\| \(dcaStep\.kind !== "manual" && dcaBusy === dcaStep\.kind\)\) && \(\s*<DcaReviewModal/.test(rl) &&
      /onClose\(\); \}\} hidden=\{startHidden\} data-instant=\{swapStartsAtConfirm === true \|\| undefined\}>/.test(m) && /\.modal-scrim\[data-instant\],\s*\.modal-scrim\[data-instant\] > \.modal \{\s*animation: none;/.test(css) && /instant=\{dcaStepSeenRef\.current\}/.test(rl) && /\.modal-scrim\[hidden\] \{\s*display: none;/.test(css) &&
      /const SWAP_START_SHOW_ANYWAY_MS = 15_000;/.test(m) &&
      // Both asset names alike, done or not.
      !/\.dca-review__leg--done \.dca-review__symbol/.test(css) &&
      /autoStart=\{swapStartsAtConfirm === true\}/.test(m) &&
      /const stepBack = swapStep\?\.onBack && swapStartsAtConfirm === true \? onClose : swapStep\?\.onBack;/.test(m) &&
      /const startingAtConfirm = swapStartsAtConfirm === true && !swapStepActive && quoteState\?\.notice == null && !pageInstead;/.test(m) &&
      // Never an empty window (2026-12-24): a wallet is needed, or the 15 seconds are over → the page itself is shown.
      /const pageInstead = swapStep\?\.waitsForUser === true \|\| startShown;/.test(m) &&
      /if \(!startHidden \|\| \(!swapStepActive && quoteState\?\.notice == null && swapStep\?\.waitsForUser !== true\)\) return;/.test(m);
  })(), "straight to the swap review");

  add("DRV-16: BTC / ETH say \"Buy BTC elsewhere, then record your purchase here.\"; the USDC banner has its own Buy USDC on Moonpay", (() => {
    const css = readFileSync(join(process.cwd(), "src/styles/dashboard.css"), "utf8");
    const modal = code("src/components/DcaReviewModal.tsx");
    return legOf(d, "btc")?.note === "Buy BTC elsewhere, then record your purchase here." && legOf(d, "eth")?.note === "Buy ETH elsewhere, then record your purchase here." &&
      d?.fundingNotice?.buy.label === "Buy USDC on Moonpay" && d.fundingNotice.buy.href === "https://www.moonpay.com/buy/usdc" &&
      /<InfoBanner\s+title=\{review\.fundingNotice\.title\}[\s\S]{0,200}action=\{\s*<a className="dca-review__button dca-review__button--link" href=\{review\.fundingNotice\.buy\.href\} target="_blank" rel="noopener noreferrer"/.test(modal) &&
      /\{action && <div className="alert__actions">\{action\}<\/div>\}/.test(code("src/components/InfoBanner.tsx")) &&
      // The DCA bars animate: grow in, glide to each new value, one sweep of light per change; still for reduced motion.
      ["src/components/SuggestionCard.tsx", "src/components/DcaReviewModal.tsx"].every((f) => /className="progress progress--animated"/.test(code(f)) && /\["--progress-to" as string\]/.test(code(f)) && /className="progress__sheen"/.test(code(f))) &&
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.progress--animated \.progress__fill \{\s*transition: none;\s*animation: none;/.test(css) &&
      /\.dca-review__leg-action \{\s*min-height: calc\(var\(--typography-button-md-line-height\) \+ 2 \* var\(--spacing-inline-gap-sm\) \+ 2px\);/.test(css);
  })(), "record + banner");

  add("DRV-17: Monthly Investment Complete renders at the very bottom of the rail — below the observations (Review Yield Positions) too", (() => {
    const v = code("src/components/SuggestionRail.tsx");
    return /const actionable = visible\.filter\(\(c\) => c\.actionability !== "observation" && !isCompletedDca\(c\)\);/.test(v) &&
      /const observations = visible\.filter\(\(c\) => c\.actionability === "observation" && !isCompletedDca\(c\)\);/.test(v) &&
      v.indexOf("{observations.map(renderCard)}") > 0 && v.indexOf("{last.map(renderCard)}") > v.indexOf("{observations.map(renderCard)}");
  })(), "completed last");

  add("DRV-18: a part that is done says \"Allocated\" beside its amount (Ashot, 2026-12-28); one bought or recorded has no second line", (() => {
    const modal = code("src/components/DcaReviewModal.tsx");
    const all = buildDcaReview({ cardId: "x", contributionUsd: 1000, funding: null, solSwapReady: true, prices: {}, gold: { block: null, swapReady: true, skipped: false },
      legs: (["sol", "btc", "paxg"] as const).map((targetId) => ({ targetId, usd: 300, open: false })) });
    const open = buildDcaReview({ cardId: "x", contributionUsd: 1000, funding: null, solSwapReady: true, prices: {}, gold: { block: null, swapReady: true, skipped: false },
      legs: (["sol", "btc", "paxg"] as const).map((targetId) => ({ targetId, usd: 300, open: true })) });
    const notes = (r: DcaReview | null) => ["sol", "btc", "paxg"].map((id) => legOf(r ?? undefined, id)?.note).join("|");
    const ahead = open && withDcaPartsDone(open, ["sol", "btc", "paxg"]);
    return notes(all) === "||" && notes(ahead) === notes(all) && ahead?.completed === true &&
      /<span className="dca-review__amount">\s*\{leg\.state === "done" && doneMark\(leg\)\}\s*<span className="dca-review__amount-usd">/.test(modal) &&
      /\{leg\.state === "done" \? leg\.note && <p className="dca-review__note">/.test(modal);
  })(), "allocated beside the amount");

  return checks;
}
