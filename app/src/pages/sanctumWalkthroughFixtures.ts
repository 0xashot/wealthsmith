/**
 * sanctumWalkthroughFixtures — every Convert to SOL and Add of a Sanctum-list token (Sanctum Part 2), each opened
 * directly (`/swap-walkthrough?sanctum=<key>`), as the Hubble group is (Ashot, 2026-12-15). REVIEW SURFACE ONLY.
 *
 * The real Portfolio rows (PortfolioStakedAssets), the real amount screen (LstSwapModal), the real route comparison and
 * the real swap confirm (SwapExecutionSection), and for the exit card the real rail — on the walkthrough's PRETEND swap
 * seam (SwapExecutionSeamContext, swapLiveSimulation): a pretend quote source, server, wallet and chain. The plan is the
 * live simulation's (simulatedSwapPlan: the captured unsigned transaction, the proof against the minimum on screen), so
 * the browser's own checks (planResolution) run on it for real. Nothing reaches a real wallet, a quote server or ours.
 *
 * Not representable: "several swaps where one fails" — a Sanctum Convert or Add is always ONE swap (one leg,
 * buildLstSwapLeg), from the row and from the exit card alike, so there is no partial ending to show.
 */
import type { SwapExecutionSeam } from "../components/swapExecution/swapExecutionSeam";
import type { SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import { demoAssessment } from "../suggestions/swapQuote/demoSwapQuote";
import { SWAP_WSOL } from "../suggestions/swapQuote/swapActionContext";
import { lstExitSuggestionId } from "../suggestions/lstExitSuggestion";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";
import type { LstSwapKind } from "../suggestions/swapExecution/lstSwapEntry";
import type { WalletPosition } from "../wallet/walletPosition";
import { BNSOL_HELD, HSOL_HELD, INF_HELD, buildStakeWalkthroughRail, stsolHeldAt, stsolWalkthroughQuoteFetcher } from "./stakeWalkthroughFixtures";
import { SIM_PLAN_DELAY_MS, SIM_WALLET_DELAY_MS, buildLiveSimulationSeam, simWait } from "./swapLiveSimulation";

/** The sample SOL price of these states: hSOL at $196 is then 1.12 SOL, about what it trades at. */
export const SANCTUM_WALKTHROUGH_SOL_PRICE_USD = 175;
const HSOL = HSOL_HELD.mint as string;
/**
 * stSOL at its market against these states' SOL: 1.1163 SOL each, $195.35 (AMENDED 2026-12-18: was $228, 1.30 SOL each —
 * a sale at Lido's full backing, which no market pays).
 */
const STSOL_HELD = stsolHeldAt(SANCTUM_WALKTHROUGH_SOL_PRICE_USD);
/** 700 stSOL: a Convert whose price impact is over the 1% ceiling (2026-12-18). */
const STSOL_LARGE = stsolHeldAt(SANCTUM_WALKTHROUGH_SOL_PRICE_USD, 700, "walkthrough-stsol-large");
/** USD per whole token — the pretend quote source prices both sides of every swap from these (and only these). */
const PRICES: Readonly<Record<string, number>> = {
  [SWAP_WSOL.mint]: SANCTUM_WALKTHROUGH_SOL_PRICE_USD,
  ...Object.fromEntries([HSOL_HELD, BNSOL_HELD, STSOL_HELD, INF_HELD].map((p) => [p.mint as string, p.priceUsd as number])),
};
/** hSOL, BNSOL, stSOL and INF held: Add works on hSOL only (a healthy SanctumSpl pool). */
const ROWS: WalletPosition[] = [HSOL_HELD, BNSOL_HELD, STSOL_HELD, INF_HELD];
/** 0.01 hSOL ($1.96): under the $3 a swap needs — Max still converts all of it, and the comparison refuses it. */
const HSOL_DUST = { ...HSOL_HELD, id: "walkthrough-hsol-dust", amount: "10000000", uiAmount: 0.01, valueUsd: 1.96 } as WalletPosition;
const FIVE_SOL = "5000000000";

export const SANCTUM_ROWS_GROUP = "Sanctum: Convert / Add" as const;
export const SANCTUM_ENDINGS_GROUP = "Sanctum: endings" as const;

export interface SanctumWalkthroughState {
  key: string;
  group: typeof SANCTUM_ROWS_GROUP | typeof SANCTUM_ENDINGS_GROUP;
  label: string;
  note: string;
  /** The Portfolio's liquid staking token rows. */
  rows: WalletPosition[];
  /** The wallet's own SOL (lamports): Add's Available and Max. */
  walletSolLamports: string;
  /**
   * What opens by itself: a row's amount screen holding this text, the hSOL exit card's review in the rail ("exit"), or
   * nothing (the table only — open a row's More menu).
   */
  open: { rowId: string; kind: LstSwapKind; text: string } | "exit" | null;
  /** The pretend quote source: a comparison with a winner (default), none within limits, too small, or no answer. */
  quote?: "ok" | "no_route" | "too_small" | "unavailable" | "too_large";
  /**
   * Lido's backing for the review's "Below Lido's backing" row (stSOL, 2026-12-18): the sample reading (default) or
   * "unread" — the read failed, so there is no row.
   */
  lidoBacking?: "sample" | "unread";
  /** The pretend server: a plan (default), switched off (503 execution_disabled), refused (400), or a plan already expired. */
  plan?: "ok" | "disabled" | "rejected" | "expired";
  /** The pretend wallet: approves (default), declines, or cannot send it (once — Try Again goes through). */
  wallet?: "approve" | "decline" | "fail";
  /** The pretend chain: lands (default), fails it, never confirms, or reports it expired unsigned-in-time. */
  chain?: "confirmed" | "failed" | "pending" | "expired";
  demo?: boolean;
}

const G1 = SANCTUM_ROWS_GROUP, G2 = SANCTUM_ENDINGS_GROUP;
const CONVERT_HSOL = { rowId: HSOL_HELD.id, kind: "convert" as const, text: "2" };
export const SANCTUM_STATES: SanctumWalkthroughState[] = [
  { key: "convert-hsol", group: G1, label: "Convert hSOL → SOL (row menu)", note: "The hSOL row's More → Convert to SOL, open with 2 hSOL typed ($392). Press Convert: the route comparison runs (Jupiter wins), then the confirm opens by itself — the terms, the minimum you get in SOL. Approve: the pretend wallet signs and the pretend chain confirms — Succeeded.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL },
  { key: "convert-exit", group: G1, label: "Convert from the exit card", note: "The hSOL exit card's review in the rail (opened by itself): Keep beside Convert to SOL. Convert to SOL converts the whole 4.2 hSOL — it spins while the routes are compared, then the same confirm as the row's opens in the review. Approve → Succeeded.", rows: ROWS, walletSolLamports: FIVE_SOL, open: "exit" },
  { key: "convert-stsol", group: G1, label: "Convert stSOL (Lido, Convert only)", note: "The stSOL row's Convert to SOL, open with 1 stSOL typed ($195.35 — its market, 1.1163 SOL each). The same comparison and confirm as hSOL: you receive about 1.11 SOL, and after Total cost the review says “Below Lido’s backing — ~14% (~0.181 SOL)” against Lido's 1.2963 (the sample reading of 2026-12-18) — a fact about the market, not a second cost. (Its More menu has Add greyed: Lido takes no deposits.)", rows: ROWS, walletSolLamports: FIVE_SOL, open: { rowId: STSOL_HELD.id, kind: "convert", text: "1" } },
  { key: "convert-stsol-no-backing", group: G1, label: "Convert stSOL: backing not read", note: "The same Convert of 1 stSOL on a day our server could not read Lido's backing: the review has no “Below Lido’s backing” row — never an old figure. Everything else is the same.", rows: ROWS, walletSolLamports: FIVE_SOL, open: { rowId: STSOL_HELD.id, kind: "convert", text: "1" }, lidoBacking: "unread" },
  { key: "convert-stsol-too-large", group: G1, label: "Convert stSOL: too large", note: "The wallet holds 700 stSOL, all typed. Press Convert: no route is within our limits (price impact 1.22%, over 1%). The banner under the description: “Converting now would cost too much” — “Selling this much stSOL at once would cost about 1.22% of its value, above our 1% limit.” — and the field opens again.", rows: [HSOL_HELD, STSOL_LARGE], walletSolLamports: FIVE_SOL, open: { rowId: STSOL_LARGE.id, kind: "convert", text: "700" }, quote: "too_large" },
  { key: "convert-too-small", group: G1, label: "Convert: too small to swap", note: "The wallet holds 0.01 hSOL ($1.96) — under the $3 a swap needs, so Min is greyed and a typed 0.01 says so. Press Max (all of it) and Convert: the comparison refuses it as too costly — “This amount is too small to swap” — and the field opens again.", rows: [HSOL_DUST, STSOL_HELD], walletSolLamports: FIVE_SOL, open: { rowId: HSOL_DUST.id, kind: "convert", text: "" }, quote: "too_small" },
  { key: "add-hsol", group: G1, label: "Add to hSOL (healthy pool)", note: "The hSOL row's More → Add, open with 1.5 SOL typed (5 SOL in the wallet; Available leaves out the 0.1 SOL kept for fees). Press Add: SOL → hSOL is compared, the confirm opens by itself, Approve → Succeeded.", rows: ROWS, walletSolLamports: FIVE_SOL, open: { rowId: HSOL_HELD.id, kind: "add", text: "1.5" } },
  { key: "add-greyed-bnsol", group: G1, label: "Add greyed: pool not confirmed (BNSOL)", note: "The table only. Open BNSOL's More menu: Add is there, greyed — hover or focus it: “We couldn’t confirm this token’s staking pool is being kept up to date…”. Convert to SOL works.", rows: ROWS, walletSolLamports: FIVE_SOL, open: null },
  { key: "add-greyed-stsol-inf", group: G1, label: "Add greyed: stSOL / INF", note: "The table only. stSOL's More → Add greyed: “Lido stopped taking deposits on Solana in 2023…”. INF's More → Add greyed too — INF has no stake pool of its own, so the reason is the pool one (“We couldn’t confirm this token’s staking pool…”), not a separate INF reason. Convert to SOL works on both.", rows: ROWS, walletSolLamports: FIVE_SOL, open: null },
  { key: "add-no-sol", group: G1, label: "Add greyed: too little SOL", note: "The table only, with 0.11 SOL in the wallet. Open hSOL's More menu: Add is greyed — hover it for the SOL needed (0.1 SOL stays for fees). On BNSOL / stSOL / INF the pool reason wins. Convert to SOL still works.", rows: ROWS, walletSolLamports: "110000000", open: null },
  { key: "no-route", group: G1, label: "No route", note: "Press Convert (2 hSOL typed): no swap meets our limits (price impact too high on Jupiter; Raydium did not answer). The banner above the footer: “No swap currently meets our limits” · “Unavailable: Raydium”, with Close and Check Again (which finds nothing new here); the field opens again for another amount.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, quote: "no_route" },
  { key: "quote-unavailable", group: G1, label: "No comparison at all", note: "Press Convert (2 hSOL typed): the quote source does not answer (as when it refuses the token). The banner: “Swap unavailable” — no route could be checked right now; nothing was submitted.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, quote: "unavailable" },

  { key: "declined", group: G2, label: "Declined in the wallet", note: "Press Convert (2 hSOL typed), then Approve: the pretend wallet declines — “Swap Canceled”: the cross, nothing was sent, one button that closes.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, wallet: "decline" },
  { key: "not-sent", group: G2, label: "Wasn't sent", note: "Convert, then Approve: the pretend wallet can't send it — “Your Swap Wasn’t Sent”. No signature, no fee; Try Again opens the amount screen again — press Convert and Approve, and this time it goes through.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, wallet: "fail" },
  { key: "failed", group: G2, label: "Didn't go through", note: "Convert, then Approve: sent, and the pretend chain fails it — “Your Swap Failed”. The transaction link, the network fee it still cost, and Try Again with the warning that another attempt may cost again.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, chain: "failed" },
  { key: "quote-expired", group: G2, label: "Quote expired", note: "Press Convert: the plan arrives already past its time — “Your Swap Quote Expired”, the clock. Get New Quote opens the amount screen again — press Convert: a fresh plan, then the terms.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, plan: "expired" },
  { key: "not-landed", group: G2, label: "Expired after signing", note: "Convert, then Approve: sent, but it was signed too late — “Your Swap Expired” and can never land (the chain finalized past it). Nothing moved; Try Again opens the amount screen again.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, chain: "expired" },
  { key: "pending", group: G2, label: "Still pending", note: "Convert, then Approve: sent, and the pretend chain never confirms. After about 90 seconds of checking — “Awaiting Confirmation” — it is still pending — not a failure, no Try Again — with the transaction link.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, chain: "pending" },
  { key: "disabled", group: G2, label: "Switched off", note: "Press Convert: the comparison shows (quotes are never switched off); the confirm then ends on “Couldn’t Prepare Your Swap”: the server answered 503 execution_disabled — what production shows until SANCTUM_LST_EXECUTION_ENABLED is on. The same ending as any switched-off swap.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, plan: "disabled" },
  { key: "refused", group: G2, label: "Refused by the server", note: "Add 1.5 SOL to hSOL — press Add: the server's own reading refuses it when the plan is built (400 pair_not_approved: the token is off the list, or for an Add the pool no longer checks out). The confirm ends on the same “Couldn’t Prepare Your Swap”, with Try Again (refused again here).", rows: ROWS, walletSolLamports: FIVE_SOL, open: { rowId: HSOL_HELD.id, kind: "add", text: "1.5" }, plan: "rejected" },
  { key: "demo", group: G2, label: "Demo Mode", note: "Demo Mode: press Convert — the comparison and the terms show; Approve is disabled, with the reason.", rows: ROWS, walletSolLamports: FIVE_SOL, open: CONVERT_HSOL, demo: true },
];

/** The hSOL exit card's id — the review an "exit" state opens by itself. */
export const SANCTUM_EXIT_CARD_ID = lstExitSuggestionId(HSOL);

/** The rail of an "exit" state: 60 SOL, 6,000 USDC and the state's tokens, built by the real pipeline, on these quotes. */
export function buildSanctumWalkthroughRail(state: SanctumWalkthroughState, quotes: SwapQuoteFetcher): RailSuggestions {
  return { ...buildStakeWalkthroughRail(undefined, state.rows, undefined, SANCTUM_WALKTHROUGH_SOL_PRICE_USD), swapQuoteFetcher: quotes };
}

/** The pretend quote source of a state. Offline: priced from the sample prices above, Jupiter winning (as in Demo). */
export function sanctumWalkthroughQuoteFetcher(state: SanctumWalkthroughState): SwapQuoteFetcher {
  return async (action) => {
    if (state.quote === "unavailable") return { ok: false, error: "unavailable" };
    if (state.quote === "too_large") return stsolWalkthroughQuoteFetcher(SANCTUM_WALKTHROUGH_SOL_PRICE_USD, "too_large")(action, { slippageBps: 50 });
    const built = demoAssessment(action, Date.now(), PRICES);
    if (!built) return { ok: false, error: "unavailable" };
    const assessment = { ...built, pairClass: "minor" as const };
    if (state.quote !== "no_route" && state.quote !== "too_small") return { ok: true, assessment };
    const reason = state.quote === "too_small" ? "estimated_cost_high" as const : "price_impact_high" as const;
    const dropRaydium = state.quote === "no_route";
    return {
      ok: true,
      assessment: {
        ...assessment, status: "no_valid_route", selectedProviderId: null, selectionBasis: null, expiresAt: null,
        expectedOutputTokens: null, minimumOutputTokens: null, blockingReasons: [reason],
        candidates: assessment.candidates.filter((c) => !dropRaydium || c.providerId !== "raydium").map((c) => ({ ...c, eligible: false, exclusionReasons: [reason] })),
        comparedProviders: dropRaydium ? ["jupiter"] : assessment.comparedProviders, // Orca left the comparison (2026-12-15)
        unavailableProviders: dropRaydium ? ["raydium"] : [],
      },
    };
  };
}

/** The pretend server, wallet and chain of a state, over the live simulation's seam. Nothing here reaches anything real. */
export function sanctumWalkthroughSeam(state: SanctumWalkthroughState): SwapExecutionSeam {
  const base = buildLiveSimulationSeam({ quoteFetcher: sanctumWalkthroughQuoteFetcher(state), walletConnected: true });
  let plans = 0;
  let sendFaults = state.wallet === "fail" ? 1 : 0;
  return {
    ...base,
    planFetcher: async (request, opts) => {
      if (state.plan === "disabled" || state.plan === "rejected") {
        await simWait(SIM_PLAN_DELAY_MS);
        // What the client makes of 503 execution_disabled and of a 400 (swapExecutionClient).
        return { ok: false, error: state.plan === "disabled" ? "disabled" : "rejected_request" };
      }
      const r = await base.planFetcher(request, opts);
      plans += 1;
      if (r.ok && state.plan === "expired" && plans === 1) return { ok: true, plan: { ...r.plan, expiresAt: new Date(Date.now() - 1_000).toISOString() } };
      return r;
    },
    submit: async (plan) => {
      if (state.wallet === "decline") { await simWait(SIM_WALLET_DELAY_MS); return { kind: "declined" }; }
      if (sendFaults > 0) { sendFaults -= 1; await simWait(SIM_WALLET_DELAY_MS); return { kind: "failed", detail: "send_failed" }; }
      return base.submit(plan);
    },
    confirmationFetcher: async (signature, opts) => {
      if (state.chain === "pending") return { ok: true, state: "pending" };
      if (state.chain === "expired") return { ok: true, state: "expired" };
      if (state.chain === "failed") return { ok: true, state: "failed", feeLamports: "19000", feeUsd: 0.0033 };
      return base.confirmationFetcher(signature, opts);
    },
  };
}
