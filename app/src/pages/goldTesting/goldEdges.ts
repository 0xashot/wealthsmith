/**
 * goldEdges — the pretend outside world of one gold case: the quote server, the server that prepares the swap, the wallet, the
 * chain, and the server that keeps the month's record. Everything between them is the product's own code.
 *
 * NOTHING HERE CAN MOVE MONEY (as pages/swapLiveSimulation.ts): the wallet is a function that waits and returns a sample
 * signature, the transaction is a captured unsigned one, and no request leaves the page. All prices and costs are made up.
 *
 * Each edge takes a LIST of answers: the first is given first, and the last one is repeated.
 */
import type { SwapExecutionSeam } from "../../components/swapExecution/swapExecutionSeam";
import type { SwapQuoteFetcher } from "../../suggestions/swapQuote/swapQuoteClient";
import type { SwapQuoteComparisonAssessment } from "../../suggestions/swapQuote/swapQuoteContracts";
import type { SwapExecutionTerms } from "../../suggestions/swapExecution/executionContracts";
import type { SwapExecutionClientError } from "../../suggestions/swapExecution/swapExecutionClient";
import type { ContributionPeriodRemote } from "../../suggestions/contributionPeriodStore";
import type { ContributionPeriodRecord } from "../../suggestions/contributionSchedule";
import { DEMO_SIGNATURE } from "../../suggestions/swapExecution/demoOutcomes";
import { demoAssessment } from "../../suggestions/swapQuote/demoSwapQuote";
import { computeSwapCostBreakdown } from "../../suggestions/swapQuote/swapCostMethodology";
import { REAL_SWAP_TAKER } from "../../suggestions/fixtures/realSwapTransactions";
import { APPROVED_GOLD_MINT } from "../../wallet/goldClass";
import { simulatedSwapPlan, simWait } from "../swapLiveSimulation";

export const GOLD_TEST_PAXG_USD = 3600;
export const GOLD_TEST_SOL_USD = 150;
const WSOL = "So11111111111111111111111111111111111111112";
const PRICES: Record<string, number> = { [APPROVED_GOLD_MINT]: GOLD_TEST_PAXG_USD, [WSOL]: GOLD_TEST_SOL_USD };

/** ok · noRoute: nothing within our limits · unavailable: the quote server fails · slow: 6 seconds, then ok · never: no answer. */
export type QuoteAnswer = "ok" | "noRoute" | "unavailable" | "slow" | "never";
/** ok (good for 25 s) · {ttlMs}: a quote with that life · slow: 6 seconds, then ok · never · or the server's refusal. */
export type PlanAnswer = "ok" | "slow" | "never" | { ttlMs: number } | { error: SwapExecutionClientError };
/** approve (after 1.4 s) · {approveAfterMs} · decline · error · never: the wallet stays open. */
export type WalletAnswer = "approve" | "decline" | "error" | "never" | { approveAfterMs: number };
/** What becomes of a signed transaction. pending: never answers. landsUnread: lands, the received amount cannot be read. */
export type ChainAnswer = "lands" | "landsUnread" | "pending" | "fails" | "failsFeeUnknown" | "expired";
/** The month's record on the server, asked when PAXG is pressed and again on Approve. */
export type MonthServerAnswer = "same" | "boughtElsewhere" | "offline";
/** linked · reconnects: closed, reopens when asked · refuses: closed, and refuses · refusesOnce: refuses, then reopens · none: no wallet known. */
export type WalletLink = "linked" | "reconnects" | "refuses" | "refusesOnce" | "none";

export interface GoldEdges {
  quotes?: QuoteAnswer[];
  /** Total cost of the swap in percent. Default 0.3 for a purchase or an ordinary swap; a sale passes its own. */
  costPct?: (usd: number) => number;
  /** What selling PAXG costs when `costPct` is not given: the same cost the suggestion was sized with, so the review shows one figure. */
  saleCostPct?: (usd: number) => number;
  plans?: PlanAnswer[];
  wallet?: WalletAnswer[];
  chain?: ChainAnswer[];
  /** Pending reads before the chain answers. Default 2 (about 4 seconds). */
  pendingReads?: number;
  link?: WalletLink;
  monthServer?: MonthServerAnswer[];
}

const taker = <T,>(list: T[] | undefined, fallback: T) => {
  let i = 0;
  const all = list && list.length > 0 ? list : [fallback];
  return (): T => all[Math.min(i++, all.length - 1)];
};
const forever = <T,>() => new Promise<T>(() => {});

/** The demo comparison for this action at the gallery's own prices, costing `costPct` in all. */
function assessmentAt(action: Parameters<SwapQuoteFetcher>[0], costPct: number): SwapQuoteComparisonAssessment | null {
  const inputUsd = action.inputAmountUsd ?? (action.inputAsset.mint === APPROVED_GOLD_MINT ? (Number(action.inputAmountRaw) / 1e6) * GOLD_TEST_PAXG_USD : null);
  const built = demoAssessment({ ...action, inputAmountUsd: inputUsd }, Date.now(), PRICES);
  if (!built || inputUsd == null) return null;
  const outPrice = PRICES[action.outputAsset.mint] ?? 1;
  const dec = action.outputAsset.decimals;
  const raw = (usd: number) => String(Math.round((usd / outPrice) * 10 ** dec));
  const tokens = (usd: number) => String(Number((usd / outPrice).toFixed(dec)));
  const outUsd = inputUsd * (1 - costPct / 100) + 0.01;
  const candidates = built.candidates.map((c) => ({
    ...c, expectedOutputUsd: outUsd, expectedOutputRaw: raw(outUsd), expectedOutputTokens: tokens(outUsd), minimumOutputRaw: raw(outUsd * 0.995),
    priceImpactPct: Number((costPct * 0.4).toFixed(3)), includedSwapFeeUsd: inputUsd * costPct * 0.005,
  }));
  const cost = computeSwapCostBreakdown(candidates[0], inputUsd);
  return {
    ...built, candidates, estimatedTotalCostUsd: cost.estimatedTotalCostUsd, estimatedTotalCostPct: cost.estimatedTotalCostPct,
    expectedOutputTokens: candidates[0].expectedOutputTokens, minimumOutputTokens: tokens(outUsd * 0.995),
  };
}

export interface GoldWorld {
  quoteFetcher: SwapQuoteFetcher;
  seam: (link: { open: boolean; reopen: () => void }) => SwapExecutionSeam;
}

/** `onLanded` hears of a swap that landed, with the terms that were signed: the case's wallet then changes. */
export function buildGoldWorld(edges: GoldEdges, onLanded: (terms: SwapExecutionTerms) => void): GoldWorld {
  const nextQuote = taker(edges.quotes, "ok"), nextPlan = taker(edges.plans, "ok"), nextWallet = taker(edges.wallet, "approve"), nextChain = taker(edges.chain, "lands");
  const good: SwapQuoteFetcher = async (action) => {
    const usd = action.inputAmountUsd ?? (Number(action.inputAmountRaw) / 1e6) * GOLD_TEST_PAXG_USD;
    const cost = edges.costPct ?? (action.inputAsset.mint === APPROVED_GOLD_MINT ? edges.saleCostPct : undefined);
    const assessment = assessmentAt(action, cost?.(usd) ?? 0.3);
    return assessment ? { ok: true, assessment } : { ok: false, error: "unavailable" };
  };
  const quoteFetcher: SwapQuoteFetcher = async (action, opts) => {
    const answer = nextQuote();
    if (answer === "never") return forever();
    await simWait(answer === "slow" ? 6_000 : 700);
    if (answer === "unavailable") return { ok: false, error: "unavailable" };
    const result = await good(action, opts);
    if (answer !== "noRoute" || !result.ok) return result;
    const a = result.assessment;
    return { ok: true, assessment: {
      ...a, status: "no_valid_route", selectedProviderId: null, selectionBasis: null, expiresAt: null, expectedOutputTokens: null, minimumOutputTokens: null,
      blockingReasons: ["estimated_cost_high"], candidates: a.candidates.map((c) => ({ ...c, eligible: false, exclusionReasons: ["estimated_cost_high"] })),
    } };
  };
  // One entry per signature: what was signed, what becomes of it, how often it has been asked about.
  let refusals = edges.link === "refuses" ? Infinity : edges.link === "refusesOnce" ? 1 : 0;
  const sent = new Map<string, { terms: SwapExecutionTerms; delivered: string; fate: ChainAnswer; reads: number; told: boolean }>();
  return {
    quoteFetcher,
    seam: ({ open, reopen }) => ({
      takerPublicKey: open ? REAL_SWAP_TAKER : null,
      ...(edges.link === "none" ? {} : { reconnect: async () => {
        await simWait(1_200);
        if (refusals-- > 0) return false;
        reopen();
        return true;
      } }),
      planFetcher: async (request) => {
        const answer = nextPlan();
        if (answer === "never") return forever();
        await simWait(answer === "slow" ? 6_000 : 900);
        if (typeof answer === "object" && "error" in answer) return { ok: false, error: answer.error };
        const built = await simulatedSwapPlan(request, good);
        if (built.ok && typeof answer === "object") built.plan.expiresAt = new Date(Date.now() + answer.ttlMs).toISOString();
        return built;
      },
      submit: async (plan) => {
        const answer = nextWallet();
        if (answer === "never") return forever();
        await simWait(typeof answer === "object" ? answer.approveAfterMs : 1_400);
        if (answer === "decline") return { kind: "declined" };
        if (answer === "error") return { kind: "failed", detail: "wallet_error" };
        // A sample signature per purchase: the first is the shared demo one, later ones differ by their first letter.
        const signature = sent.size === 0 ? DEMO_SIGNATURE : `${"23456789"[sent.size % 8]}${DEMO_SIGNATURE.slice(1)}`;
        sent.set(signature, { terms: plan.terms, delivered: plan.verification.simulatedDeliveredRaw, fate: nextChain(), reads: 0, told: false });
        // Lands whether or not anyone is still looking at the review: as a real transaction does.
        const entry = sent.get(signature);
        if (entry && (entry.fate === "lands" || entry.fate === "landsUnread")) {
          setTimeout(() => { if (!entry.told) { entry.told = true; onLanded(entry.terms); } }, ((edges.pendingReads ?? 2) + 1) * 2_000);
        }
        return { kind: "submitted", signature };
      },
      confirmationFetcher: async (signature) => {
        const entry = sent.get(signature);
        if (!entry || entry.fate === "pending") return { ok: true, state: "pending" };
        entry.reads += 1;
        if (entry.reads <= (edges.pendingReads ?? 2)) return { ok: true, state: "pending" };
        if (entry.fate === "expired") return { ok: true, state: "expired" };
        if (entry.fate === "fails") return { ok: true, state: "failed", feeLamports: "19000", feeUsd: 0.00285 };
        if (entry.fate === "failsFeeUnknown") return { ok: true, state: "failed", feeLamports: null, feeUsd: null };
        return { ok: true, state: "confirmed", deliveredRaw: entry.fate === "landsUnread" ? null : entry.delivered, feeLamports: "19000", feeUsd: 0.00285 };
      },
    }),
  };
}

/** The server that keeps the month: answers normally on opening, then as `answers` says each time PAXG asks it. */
export function buildMonthServer(record: ContributionPeriodRecord | null, answers: MonthServerAnswer[] | undefined): ContributionPeriodRemote {
  let kept = record, first = true;
  const next = taker(answers, "same");
  const savedAtMs = () => (kept ? Date.now() - 1_000 : null);
  return {
    load: async () => {
      await simWait(250);
      if (first) { first = false; return { record: kept, savedAtMs: savedAtMs() }; }
      const answer = next();
      if (answer === "offline") throw new Error("offline (pretend)");
      if (answer === "boughtElsewhere" && kept) {
        kept = { ...kept, legs: kept.legs.map((l) => (l.targetId === "paxg" && l.completedAtMs == null ? { ...l, completedAtMs: Date.now(), completedBy: "in_app_swap" as const, executedUsd: l.usd } : l)) };
      }
      return { record: kept, savedAtMs: savedAtMs() };
    },
    save: async (_scope, saved) => { await simWait(100); kept = saved; return { record: kept, savedAtMs: savedAtMs() }; },
  };
}
