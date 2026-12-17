/**
 * dcaUsdcFunding.fixtures — the USDC a DCA needs on Solana, and the "Get USDC" suggestion (Ashot, 2026-12-07). Held here:
 *
 *   DUF-1  his example: SOL $200 + USDC $150 (+ BTC $400, ETH $250 not counted) → required $350; $100 available → $250 more;
 *   DUF-2  the shortfall is never negative; BTC / ETH never count; an asset already done needs no more USDC;
 *   DUF-3  available eligible USDC excludes the Safety Buffer's, what this period already committed, and anything not in the wallet;
 *   DUF-4  the Get USDC suggestion: only when short; offers receiving over Solana and buying with MoonPay — never a swap;
 *   DUF-5  through the rail: placed before the DCA cards, BTC / ETH cards unaffected;
 *   DUF-6  it resolves by itself when the USDC arrives — and the USDC contribution then counts as held, its amount committed;
 *   DUF-7  the Kamino card goes just below the DCA, and never offers the USDC the DCA has spoken for;
 *   DUF-8  Get USDC is the Top Pick whenever it shows (exactly one Top Pick; no card moves).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { GET_USDC_CARD_ID, GET_USDC_MOONPAY_URL, buildGetUsdcSuggestion, computeDcaUsdcFunding, walletUsdcAboveBufferUsd } from "../dcaUsdcFunding";
import { deriveRailSuggestions } from "../useRailSuggestions";
import { DEMO_GOAL } from "../demoContributionScenario";
import { buildDemoMarketCacheInput, DEMO_MARKET_CACHE_STATE } from "../demoMarketConditions";
import type { ContributionPeriodRecord } from "../contributionSchedule";
import type { WalletPosition } from "../../wallet/walletPosition";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = (usd: number) => ({ id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(Math.round((usd / 150) * 1e9)), uiAmount: usd / 150, decimals: 9, priceUsd: 150, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const usdc = (usd: number) => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC, amount: String(Math.round(usd * 1e6)), uiAmount: usd, decimals: 6, priceUsd: 1, valueUsd: usd, detection: "direct_wallet_balance" }) as unknown as WalletPosition;
const manual = (sym: string, amount: number, price: number) => ({ id: `manual-${sym}`, source: "wallet", type: "token", symbol: sym, name: sym, amount: String(amount), uiAmount: amount, decimals: 8, priceUsd: price, valueUsd: amount * price, detection: "manual_entry" }) as unknown as WalletPosition;
const EXT = [manual("BTC", 2000 / 90000, 90000), manual("ETH", 2000 / 3000, 3000)];

function rail(opts: { positions: WalletPosition[]; record?: ContributionPeriodRecord | null; scheduled?: boolean }) {
  const nowMs = Date.parse("2026-12-07T10:00:00Z");
  return deriveRailSuggestions({
    positions: opts.positions, pricedAsOf: nowMs, goal: DEMO_GOAL, dataMode: "demo_fixture", externalMeasurementPositions: EXT,
    marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    ...(opts.scheduled === false ? {} : { contributionSchedule: { nowMs, record: opts.record ?? null } }),
  });
}

export function runDcaUsdcFundingFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const open = (sol: number, usdcLeg: number, btc = 0, eth = 0) => [
    { targetId: "sol" as const, usd: sol, open: true }, { targetId: "usdc" as const, usd: usdcLeg, open: true },
    ...(btc ? [{ targetId: "btc" as const, usd: btc, open: true }] : []), ...(eth ? [{ targetId: "eth" as const, usd: eth, open: true }] : []),
  ];

  add("DUF-1: his example — SOL $200 + USDC $150 need $350 of USDC (BTC $400 and ETH $250 are not counted); $100 available → $250 more", (() => {
    const f = computeDcaUsdcFunding({ legs: open(200, 150, 400, 250), usdcAboveBufferUsd: 100 });
    return f.solUsd === 200 && f.usdcUsd === 150 && f.requiredUsd === 350 && f.availableEligibleUsd === 100 && f.shortfallUsd === 250;
  })(), "example");

  add("DUF-2: the shortfall is never negative; BTC / ETH never count; an asset already done needs no more USDC", (() => {
    const plenty = computeDcaUsdcFunding({ legs: open(200, 150, 400, 250), usdcAboveBufferUsd: 5000 });
    const exact = computeDcaUsdcFunding({ legs: open(200, 150), usdcAboveBufferUsd: 350 });
    const cent = computeDcaUsdcFunding({ legs: open(200, 150), usdcAboveBufferUsd: 349.99 });
    const onlyOthers = computeDcaUsdcFunding({ legs: [{ targetId: "btc", usd: 400, open: true }, { targetId: "eth", usd: 250, open: true }], usdcAboveBufferUsd: 0 });
    const solDone = computeDcaUsdcFunding({ legs: [{ targetId: "sol", usd: 200, open: false }, { targetId: "usdc", usd: 150, open: true }], usdcAboveBufferUsd: 0 });
    return plenty.shortfallUsd === 0 && plenty.requiredUsd === 350 && exact.shortfallUsd === 0 && cent.shortfallUsd === 0.01 &&
      onlyOthers.requiredUsd === 0 && onlyOthers.shortfallUsd === 0 && solDone.requiredUsd === 150 && solDone.solUsd === 0 &&
      computeDcaUsdcFunding({ legs: open(200, 150), usdcAboveBufferUsd: -50 }).availableEligibleUsd === 0;
  })(), "bounds");

  add("DUF-3: available eligible USDC excludes the Safety Buffer's, what this period has committed, and USDC not in the wallet", (() => {
    // The buffer: $3,100 of USDC against a $3,000 buffer leaves $100; exactly the buffer leaves nothing.
    const spare = (walletUsdcUsd: number, bufferCountedStableUsd: number) => walletUsdcAboveBufferUsd({ walletUsdcUsd, bufferTargetUsd: 3000, bufferCountedStableUsd });
    // Committed: the period's USDC contribution, once done, cannot also buy the SOL.
    const committed = computeDcaUsdcFunding({ legs: [{ targetId: "sol", usd: 200, open: true }, { targetId: "usdc", usd: 150, open: false }], usdcAboveBufferUsd: 250, committedUsd: 150 });
    const railSrc = readFileSync(join(process.cwd(), "src/suggestions/useRailSuggestions.ts"), "utf8");
    return spare(3100, 3100) === 100 && spare(3000, 3000) === 0 && spare(2500, 2500) === 0 &&
      // Another stablecoin covering the buffer frees the USDC — but never more than the wallet's own USDC.
      spare(500, 3500) === 500 && spare(200, 9000) === 200 &&
      committed.availableEligibleUsd === 100 && committed.requiredUsd === 200 && committed.shortfallUsd === 100 &&
      // Not in the wallet = not available now: only a direct wallet balance of the USDC mint is ever counted.
      /p\.type === "token" && p\.detection === "direct_wallet_balance" && typeof p\.uiAmount === "number" && typeof p\.priceUsd === "number"\) \{\s*walletUsdcUsd \+=/.test(railSrc) &&
      /walletUsdcAboveBufferUsd\(\{ walletUsdcUsd, bufferTargetUsd: buffer\.targetUsd, bufferCountedStableUsd: buffer\.stableUsd \?\? 0 \}\)/.test(railSrc);
  })(), "eligible");

  add("DUF-4: Add USDC for Your Plan (was Get USDC) — only when short; it offers receiving over Solana and buying with MoonPay, and never a swap or a transaction", (() => {
    const none = buildGetUsdcSuggestion(computeDcaUsdcFunding({ legs: open(200, 150), usdcAboveBufferUsd: 350 }));
    const s = buildGetUsdcSuggestion(computeDcaUsdcFunding({ legs: open(200, 150, 400, 250), usdcAboveBufferUsd: 100 }));
    if (none !== null || !s) return false;
    const text = `${s.card.description} ${s.review.whySection.body}`;
    return s.card.id === GET_USDC_CARD_ID && s.card.title === "Add USDC for Your Plan" && s.card.impact_text === "Add $250 of USDC" &&
      // The card: what is needed, for what, and what is already there (2026-12-07; the card was "Get USDC").
      s.card.description === "Your plan needs 350 USDC: $200 to buy SOL and $150 to keep in USDC. You already have 100 USDC available." &&
      // Nothing available: no "You already have 0 USDC".
      buildGetUsdcSuggestion(computeDcaUsdcFunding({ legs: open(200, 150), usdcAboveBufferUsd: 0 }))?.card.description === "Your plan needs 350 USDC: $200 to buy SOL and $150 to keep in USDC." &&
      s.review.keyMetrics.map((m) => `${m.label}=${m.value}${m.emphasis ? "!" : ""}`).join("|") === "Needed for your plan=$350|Available now=$100|Still needed=$250!" &&
      /m\.emphasis \? "review-modal__metric-value review-modal__metric-value--strong"/.test(readFileSync(join(process.cwd(), "src/components/SuggestionReviewModal.tsx"), "utf8")) &&
      // The review says only what is needed and why — no Safety Buffer note, no "clears by itself", and no
      // "Receive USDC on Solana" block (all removed at Ashot's request, 2026-12-07).
      s.review.whySection.body === s.card.description &&
      !("receiveSection" in s.review) &&
      s.review.externalLink?.url === GET_USDC_MOONPAY_URL && s.review.externalLink.ctaLabel === "Buy USDC on Moonpay" &&
      s.card.cta.executes_transaction === false && s.card.cta.requires_wallet_signature === false && s.review.executionControlsPresent === false &&
      !/swap|sell|convert/i.test(text) && !/BTC|ETH/.test(text);
  })(), "suggestion");

  const short = rail({ positions: [sol(2200), usdc(3100)] });
  add("DUF-5: through the rail — Get USDC sits right before the DCA cards; BTC and ETH cards are not part of the sum; nothing offers a swap for it", (() => {
    const ids = short.cards.map((c) => c.id);
    const at = ids.indexOf(GET_USDC_CARD_ID);
    const f = short.dcaUsdcFunding;
    const legs = short.contributionPeriod?.record?.legs ?? [];
    const leg = (id: string) => legs.find((l) => l.targetId === id)?.usd ?? 0;
    const dcaCard = short.cards.find((c) => c.type === "dca_buy");
    const symbols = (dcaCard?.allocationRows ?? []).map((r) => r.symbol);
    // Get USDC BEFORE the one DCA card — at the very top, since it is the Top Pick and the Top Pick is always first
    // (Ashot, 2026-12-07) — and the Kamino card only after the DCA (DUF-7).
    return at === 0 && ids.indexOf(dcaCard?.id ?? "") > at && short.cards.filter((c) => c.type === "dca_buy").length === 1 &&
      symbols.includes("BTC") && symbols.includes("ETH") &&
      !!f && f.requiredUsd === leg("sol") + leg("usdc") && f.availableEligibleUsd === 100 && f.shortfallUsd === f.requiredUsd - 100 &&
      short.contributionReviewById[GET_USDC_CARD_ID]?.externalLink?.url === GET_USDC_MOONPAY_URL && short.swapActionById?.[GET_USDC_CARD_ID] === undefined &&
      // Without a schedule (Demo, review surfaces) the same calculation and card apply.
      rail({ positions: [sol(2200), usdc(3100)], scheduled: false }).cards.some((c) => c.id === GET_USDC_CARD_ID);
  })(), "rail placement");

  add("DUF-6: it resolves by itself when the USDC arrives — and the USDC contribution then counts as held, its amount committed", (() => {
    const rec = short.contributionPeriod?.record;
    const f = short.dcaUsdcFunding;
    if (!rec || !f) return false;
    const part = rail({ positions: [sol(2200), usdc(3100 + 100)], record: rec });
    const all = rail({ positions: [sol(2200), usdc(3100 + f.shortfallUsd)], record: rec });
    const usdcLeg = all.contributionPeriod?.record?.legs.find((l) => l.targetId === "usdc");
    const solLeg = all.contributionPeriod?.record?.legs.find((l) => l.targetId === "sol");
    // The same record read again (a refresh): still resolved, nothing reopened.
    const again = rail({ positions: [sol(2200), usdc(3100 + f.shortfallUsd)], record: all.contributionPeriod?.record ?? null });
    return part.cards.some((c) => c.id === GET_USDC_CARD_ID) && part.dcaUsdcFunding?.shortfallUsd === f.shortfallUsd - 100 &&
      !all.cards.some((c) => c.id === GET_USDC_CARD_ID) && all.dcaUsdcFunding?.shortfallUsd === 0 &&
      usdcLeg?.completedBy === "usdc_arrived" && solLeg?.completedAtMs == null &&
      // What is left to fund is the SOL purchase, and exactly its amount is still available (the USDC part is committed).
      all.dcaUsdcFunding?.requiredUsd === solLeg?.usd && all.dcaUsdcFunding?.availableEligibleUsd === solLeg?.usd &&
      // On the DCA card the USDC row is now marked done; the SOL row is still to do.
      all.cards.find((c) => c.type === "dca_buy")?.allocationRows?.find((r) => r.symbol === "USDC")?.done === true &&
      all.cards.find((c) => c.type === "dca_buy")?.allocationRows?.find((r) => r.symbol === "SOL")?.done !== true &&
      !again.cards.some((c) => c.id === GET_USDC_CARD_ID) && again.contributionPeriod?.changed === false;
  })(), "resolves");

  add("DUF-7: Kamino goes just below the DCA and never offers the USDC the DCA has spoken for (buffer share untouched)", (() => {
    const nowMs = Date.parse("2026-12-07T10:00:00Z");
    // Expenses $2,000 → a $6,000 buffer. The real-wallet rail has no live Kamino rate here, so its card states the eligible amount.
    const real = (usdcUsd: number, monthly: number | null) => deriveRailSuggestions({
      positions: [sol(11000), usdc(usdcUsd)], pricedAsOf: nowMs, goal: { ...DEMO_GOAL, expenses_monthly: 2000, monthly_saving_goal: monthly }, dataMode: "real_wallet",
      marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    });
    const kaminoUsd = (r: ReturnType<typeof real>) => Number((r.cards.find((c) => c.title === "Earn Yield on USDC")?.impact_text.match(/\$([\d,.]+)/)?.[1] ?? "NaN").replace(/,/g, ""));
    const order = (r: { cards: { id: string; title: string }[] }) => {
      const ids = r.cards.map((c) => c.id);
      const lastDca = ids.reduce((last, id, i) => (id.startsWith("contribution_") ? i : last), -1);
      return lastDca >= 0 && r.cards.findIndex((c) => c.title === "Earn Yield on USDC") > lastDca;
    };
    const noDca = real(6300, null);
    const shortDca = real(6300, 1000);
    const fundedDca = real(8500, 1000);
    // Demo's older card: below the DCA cards too, and not the Top Pick.
    const demo = rail({ positions: [sol(2200), usdc(3100)], scheduled: false });
    const demoKamino = demo.cards.find((c) => c.title === "Earn Yield on USDC");
    /* AMENDED 2026-12-17: was 4500 / 4200 / 5700 / 6700 ($300 or $2,500 above the buffer + 70% of the $6,000 buffer) —
       owner decision 2026-12-16: Medium may keep up to 100% of the buffer in Kamino SOL/BTC, so the buffer part is $6,000. */
    return !noDca.cards.some((c) => c.type === "dca_buy") && kaminoUsd(noDca) === 6300 &&
      // $300 above the buffer is what the DCA will use → Kamino offers $300 less; the DCA's figures are unchanged.
      shortDca.dcaUsdcFunding?.reservedForDcaUsd === 300 && kaminoUsd(shortDca) === 6000 && shortDca.dcaUsdcFunding?.shortfallUsd === 700 && order(shortDca) &&
      // $2,500 above the buffer, $1,000 spoken for → $1,000 less than the $8,500 it would otherwise offer.
      fundedDca.dcaUsdcFunding?.reservedForDcaUsd === 1000 && kaminoUsd(fundedDca) === 7500 && kaminoUsd(real(8500, null)) === 8500 && order(fundedDca) &&
      !!demoKamino && order(demo) && demoKamino.is_top_pick !== true;
  })(), "kamino below");

  add("DUF-8: Get USDC is the Top Pick whenever it shows — the only one; the engine's own pick returns when the USDC is there; no card moves", (() => {
    const nowMs = Date.parse("2026-12-07T10:00:00Z");
    const real = (usdcUsd: number) => deriveRailSuggestions({
      positions: [sol(11000), usdc(usdcUsd)], pricedAsOf: nowMs, goal: { ...DEMO_GOAL, expenses_monthly: 2000 }, dataMode: "real_wallet",
      marketConditionsCacheInput: buildDemoMarketCacheInput(nowMs), marketConditionsCacheState: DEMO_MARKET_CACHE_STATE, targetGeneratedAt: nowMs,
    });
    const tops = (r: { cards: { id: string; is_top_pick: boolean; badge: string }[] }) => r.cards.filter((c) => c.is_top_pick).map((c) => `${c.id}:${c.badge}`).join();
    const shortRail = real(6300);
    const fundedRail = real(8500);
    // The engine's own pick for this wallet (the staking card) — Top Pick again once Get USDC is gone.
    const enginePick = fundedRail.cards.find((c) => c.is_top_pick);
    const demo = rail({ positions: [sol(2200), usdc(3100)], scheduled: false });
    return tops(shortRail) === `${GET_USDC_CARD_ID}:Top Pick` && !fundedRail.cards.some((c) => c.id === GET_USDC_CARD_ID) &&
      !!enginePick && enginePick.id !== GET_USDC_CARD_ID && tops(fundedRail) === `${enginePick.id}:Top Pick` &&
      // The card that gave it up is still there, without the badge. THE TOP PICK IS ALWAYS FIRST (Ashot, 2026-12-07):
      // Get USDC is at the top, and the engine's own pick — first without it — now comes right after it.
      shortRail.cards.find((c) => c.id === enginePick.id)?.is_top_pick === false && shortRail.cards.find((c) => c.id === enginePick.id)?.badge === "" &&
      shortRail.cards[0].id === GET_USDC_CARD_ID && shortRail.cards[1].id === enginePick.id && fundedRail.cards[0].id === enginePick.id &&
      tops(demo) === `${GET_USDC_CARD_ID}:Top Pick`;
  })(), "top pick");

  return checks;
}
