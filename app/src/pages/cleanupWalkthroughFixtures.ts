/**
 * cleanupWalkthroughFixtures — the walkthrough's Trim and Burn states for tokens WealthSmith does not count
 * (`/swap-walkthrough?cleanup=…`, Long Tail hackathon 2026-12-02). Each runs the LIVE flow — the real rail, review,
 * confirm step and the app's own check of the transaction — against a pretend wallet, a pretend server and a scripted
 * chain. Nothing here can reach a wallet or the network.
 *
 * THE PRETEND SERVER BUILDS REAL-SHAPED TRANSACTIONS: the same builder the server uses, on a pretend chain read, so
 * the app's own check (only BurnChecked + CloseAccount of the named tokens, rent to the wallet) runs on real bytes.
 * The sales run on the swap walkthrough's pretend swap server (swapLiveSimulation), as every Trim state does.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import type { TokenCleanupSeam } from "../components/tokenCleanup/tokenCleanupSeam";
import { buildTokenCleanupTransaction, type TokenCleanupChainAccount } from "../suggestions/tokenCleanup/tokenCleanupBuilder";
import type { TokenCleanupClientResult } from "../suggestions/tokenCleanup/tokenCleanupClient";
import type { TokenCleanupPlan, TokenCleanupRequest } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import { decodeTokenCleanupTransaction, tokenCleanupNetworkFeeLamports } from "../suggestions/tokenCleanup/tokenCleanupVerification";
import type { SubmitOutcome } from "../suggestions/swapExecution/submitResolution";
import type { SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import { demoAssessment } from "../suggestions/swapQuote/demoSwapQuote";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";
import { DEMO_TOKEN_CHECK_LEFT_OUT } from "../suggestions/tokenCheck/demoTokenCheckPositions";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "../wallet/walletPosition";
import type { WalletPosition } from "../wallet/walletPosition";
import { demoWalletPositions } from "../state/demoWalletPositions";
import { BURN_LEFT_OUT_SUGGESTION_ID, SELL_LEFT_OUT_SUGGESTION_ID, buildLeftOutCleanupRail, solPriceFromPositions, withLeftOutCleanup, type LeftOutDisposition } from "../tokenCleanup/leftOutCleanupRail";
import { buildTrimWalkthroughRail, MOBY_MINT, WIF_MINT } from "./endToEndTestingFixtures";
import { trimSimQuoteFetcher } from "./swapLiveSimulation";
import { DEMO_LEFT_OUT_DISPOSITIONS } from "../tokenCleanup/leftOutDispositions";
import { WALKTHROUGH_STAKE_WALLET } from "./stakeWalkthroughTransactions";

/** Ashot's public wallet, as the staking walkthrough uses it. Never signs here: the pretend wallet does. */
export const WALKTHROUGH_CLEANUP_WALLET = WALKTHROUGH_STAKE_WALLET;
const PRETEND_SIGNATURE = "3oxRM1QrjMfCTiC2FZW15rXRKzKQomcogEP77C9aBcds9DKCXWwNcZrLwkSKKfYMZxQbzFpeuiTZmiF1gYpKv7r8";
/** A token account's rent as measured on mainnet 2026-12-03, so the pretend chain agrees with the live one. */
const RENT = 1_488_440n;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One more uncounted token that can be sold, so a two-token Trim has something to choose from. */
export const WALKTHROUGH_MOOD: WalletPosition = {
  id: "walk-mood", source: "wallet", type: "token", symbol: "MOOD", name: "Unknown token",
  mint: "TestTrimMood11111111111111111111111111111111", amount: "1250000000000", uiAmount: 1_250_000, decimals: 6,
} as WalletPosition;
const [CAT, AURA, CHUBBY, UNKNOWN] = DEMO_TOKEN_CHECK_LEFT_OUT;
const ALL_TOKENS = [CAT, AURA, CHUBBY, UNKNOWN, WALKTHROUGH_MOOD];

/** The pretend wallet's token accounts: one per token, addresses fixed for the page's life (a fresh plan must match). */
const accountAddress = new Map<string, string>();
function pretendAccount(mint: string, emptied: boolean): TokenCleanupChainAccount | null {
  const p = ALL_TOKENS.find((t) => t.mint === mint);
  if (!accountAddress.has(mint)) accountAddress.set(mint, Keypair.generate().publicKey.toBase58());
  // Any other token is one a Trim just sold (BONK, WIF…): its account is there, and empty.
  if (!p) return emptied ? { address: accountAddress.get(mint) as string, programId: TOKEN_PROGRAM_ID, amountRaw: "0", decimals: 6, lamports: RENT, frozen: false } : null;
  return { address: accountAddress.get(mint) as string, programId: TOKEN_2022_PROGRAM_ID, amountRaw: emptied ? "0" : (p.amount as string), decimals: 6, lamports: RENT, frozen: false };
}

/** What the server would answer, built by the server's own builder on a pretend chain read. */
async function pretendPlan(request: TokenCleanupRequest): Promise<TokenCleanupPlan | null> {
  const built = await buildTokenCleanupTransaction(request, {
    rpc: {
      getLatestBlockhash: async () => ({ blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1_000 }),
      // A close is asked after the sale emptied the account; a burn of a token that still holds everything.
      getTokenAccounts: async (_w, mint) => { const a = pretendAccount(mint, request.kind === "close"); return a ? [a] : []; },
    },
  });
  if (built.kind !== "built") return null;
  const decoded = decodeTokenCleanupTransaction(built.unsignedTransaction);
  const fee = decoded.ok ? tokenCleanupNetworkFeeLamports(decoded.instructions) : null;
  if (fee == null) return null;
  const now = Date.now();
  return {
    planId: `walk_${now}`, actionId: request.actionId, unsignedTransaction: built.unsignedTransaction,
    terms: { kind: request.kind, accounts: built.accounts, reclaimLamports: built.reclaimLamports.toString(), networkFeeLamports: fee.toString(), solPriceUsd: solPriceFromPositions(demoWalletPositions) },
    verification: { simulatedWalletDeltaLamports: (built.reclaimLamports - fee).toString(), checkedAt: new Date(now).toISOString(), methodologyVersion: "walkthrough" },
    lastValidBlockHeight: built.lastValidBlockHeight, builtAt: built.builtAt, expiresAt: new Date(now + 40_000).toISOString(),
  };
}

export interface CleanupWalkthroughState {
  key: string;
  group: string;
  label: string;
  note: string;
  /** Where it starts: a Smith AI card's review opened by itself, or the Liquid Assets table and its drawers. */
  view: "card" | "table";
  /** Which card opens: the Burn card, a one-token Trim, a two-token Trim, or the wallet's own Trim with one joined. */
  card?: "burn" | "trim1" | "trim2" | "merged";
  /** The burn / close step's pretend edges. Default: the server answers, the wallet approves, the chain confirms. */
  live?: {
    plan?: "ok" | "disabled" | "frozen" | "unavailable_once";
    /** Applies to the burn / close step's wallet request only (a sale's wallet is the swap walkthrough's). */
    wallet?: "approve" | "decline" | "fail";
    chain?: "confirmed" | "failed" | "never" | "expired";
  };
}

export const CLEANUP_STATES: CleanupWalkthroughState[] = [
  { key: "burn", group: "Burn", label: "Burn lands", view: "card", card: "burn", note: "The Burn card's review opens by itself: $CAT, $AURA and the unknown token, each with why. Burn → the plan is prepared and checked → Approve → the pretend wallet signs → confirmed: burned, ~0.0061 SOL back." },
  { key: "burn-declined", group: "Burn", label: "Declined in wallet", view: "card", card: "burn", live: { wallet: "decline" }, note: "Burn → Approve → the wallet declines: Burn Canceled, with Close alone — as a declined swap. The back arrow returns to the token selector." },
  { key: "burn-unavailable", group: "Burn", label: "Couldn't prepare, then works", view: "card", card: "burn", live: { plan: "unavailable_once" }, note: "The server can't prepare it the first time. Try Again asks again and it goes through." },
  { key: "burn-off", group: "Burn", label: "Switched off", view: "card", card: "burn", live: { plan: "disabled" }, note: "BURN_EXECUTION_ENABLED is not \"true\" on the server — what production shows until Vahan switches it on. No Try Again." },
  { key: "burn-frozen", group: "Burn", label: "Frozen token", view: "card", card: "burn", live: { plan: "frozen" }, note: "The issuer froze one of the tokens, so it can't be burned. Nothing was sent; no Try Again." },
  { key: "burn-reverted", group: "Burn", label: "Didn't go through", view: "card", card: "burn", live: { chain: "failed" }, note: "Signed and sent, then rejected by the network: the tokens are unchanged, only the fee was charged. Links to the transaction; Try Again." },
  { key: "burn-expired", group: "Burn", label: "Expired before it landed", view: "card", card: "burn", live: { chain: "expired" }, note: "Signed too late — the chain passed the transaction's last valid block. Nothing moved; Try Again." },
  { key: "burn-pending", group: "Burn", label: "Still pending", view: "card", card: "burn", live: { chain: "never" }, note: "Sent, and the chain never answers. After 90 seconds: \"Still Pending\" with the transaction link, and no Try Again — it may still land." },

  { key: "trim1", group: "Trim", label: "One token, then Close Accounts", view: "card", card: "trim1", note: "One uncounted token (Chubby). No selector: Trim goes straight to its terms → Approve → the sale lands → the success screen offers Close Accounts → Approve → the emptied account is closed and its SOL comes back." },
  { key: "trim2", group: "Trim", label: "Two tokens, then Close Accounts", view: "card", card: "trim2", note: "Chubby and MOOD. Trim → the selector → Trim 2 Tokens runs them one at a time → the summary offers Close Accounts → one approval closes both emptied accounts." },
  { key: "trim-merged", group: "Trim", label: "Joined into an existing Trim", view: "card", card: "merged", note: "The wallet already has a Trim (BONK, WIF, MOBY). Chubby, which WealthSmith doesn't count, joins it as one more row — Portfolio share \u201c\u2014\u201d — and one more token in the selector. The same modal and flow; after the sales, Close Accounts closes every emptied account." },
  { key: "trim1-close-declined", group: "Trim", label: "Close declined", view: "card", card: "trim1", live: { wallet: "decline" }, note: "The sale lands; then Close Accounts is declined in the wallet: Close Canceled, with Close alone. The account stays open." },
  { key: "trim1-close-off", group: "Trim", label: "Close switched off", view: "card", card: "trim1", live: { plan: "disabled" }, note: "The sale lands, but closing is switched off on the server (BURN_EXECUTION_ENABLED off): the close step says it isn't available yet." },

  { key: "drawer", group: "From a token's drawer", label: "Liquid Assets", view: "table", note: "The Liquid Assets table with the uncounted tokens on page 2. Open $CAT: Burn (bottom-right) runs the burn for that token alone. Open Chubby: Trim runs its sale, then Close Accounts. Everything on the pretend wallet and server." },
];

/** Offline quotes: an uncounted token from the action's own dollar amount (as Demo Mode's are); the walkthrough Trim's
 *  own tokens from its pretend quotes (WIF one route only, MOBY refused for price impact). */
const trimTokensFetcher = trimSimQuoteFetcher({ singleRoute: [WIF_MINT], blocked: [MOBY_MINT] });
export const cleanupWalkthroughQuoteFetcher: SwapQuoteFetcher = async (action, opts) => {
  if (!ALL_TOKENS.some((t) => t.mint === action.inputAsset.mint)) return trimTokensFetcher(action, opts);
  const a = demoAssessment(action, Date.now());
  return a ? { ok: true, assessment: a } : { ok: false, error: "unavailable" };
};

/** The rail the card states open: built by the real card builder, on the LIVE branch (no Demo Mode flag). */
export function buildCleanupWalkthroughRail(card: NonNullable<CleanupWalkthroughState["card"]>): { rail: RailSuggestions; openId: string } {
  if (card === "merged") {
    // The walkthrough's own Trim, built by the real pipeline, with Chubby joined by the real merge.
    const base = buildTrimWalkthroughRail("three");
    const extra = buildLeftOutCleanupRail({ leftOut: [CHUBBY], dispositions: DEMO_LEFT_OUT_DISPOSITIONS, solPriceUsd: solPriceFromPositions(demoWalletPositions), generatedAt: new Date().toISOString() });
    const rail = withLeftOutCleanup(base, extra);
    return { rail: { ...rail, swapQuoteFetcher: cleanupWalkthroughQuoteFetcher }, openId: rail.cards.find((c) => c.type === "trim_long_tail")?.id ?? "" };
  }
  const sets: Record<Exclude<typeof card, "merged">, { leftOut: WalletPosition[]; dispositions: ReadonlyMap<string, LeftOutDisposition> }> = {
    burn: { leftOut: [CAT, AURA, UNKNOWN], dispositions: DEMO_LEFT_OUT_DISPOSITIONS },
    trim1: { leftOut: [CHUBBY], dispositions: DEMO_LEFT_OUT_DISPOSITIONS },
    trim2: { leftOut: [CHUBBY, WALKTHROUGH_MOOD], dispositions: new Map([...DEMO_LEFT_OUT_DISPOSITIONS, [WALKTHROUGH_MOOD.mint as string, { kind: "sell", expectedUsd: 14.2 }]]) },
  };
  const extra = buildLeftOutCleanupRail({ ...sets[card], solPriceUsd: solPriceFromPositions(demoWalletPositions), generatedAt: new Date().toISOString() });
  const openId = card === "burn" ? extra.cards.find((c) => c.id.startsWith(BURN_LEFT_OUT_SUGGESTION_ID))?.id ?? "" : SELL_LEFT_OUT_SUGGESTION_ID;
  return {
    openId,
    rail: {
      cards: extra.cards, reviewDetailsById: extra.reviewDetailsById, contributionReviewById: {}, stableYieldReviewById: {},
      swapActionById: extra.swapActionById, burnReviewById: extra.burnReviewById, swapQuoteFetcher: cleanupWalkthroughQuoteFetcher,
      available: extra.cards.length > 0, loading: false,
    },
  };
}

/** The burn / close step's pretend edges for a state. */
export function cleanupWalkthroughSeam(state: CleanupWalkthroughState): TokenCleanupSeam {
  let planCalls = 0;
  return {
    walletPublicKey: WALKTHROUGH_CLEANUP_WALLET,
    planFetcher: async (request): Promise<TokenCleanupClientResult> => {
      await wait(900);
      planCalls += 1;
      const answer = state.live?.plan ?? "ok";
      if (answer === "disabled") return { ok: false, error: "disabled" };
      if (answer === "frozen") return { ok: false, error: "frozen" };
      // An outage happens once, so Try Again can be seen working (the fresh plan at Approve is a second call: skip it).
      if (answer === "unavailable_once" && planCalls === 1) return { ok: false, error: "unavailable" };
      const plan = await pretendPlan(request);
      return plan ? { ok: true, plan } : { ok: false, error: "unavailable" };
    },
    submit: async (plan): Promise<SubmitOutcome> => {
      await wait(1400);
      // The pretend wallet reads what it signs, as a real one would.
      try { VersionedTransaction.deserialize(Buffer.from(plan.unsignedTransaction, "base64")); } catch { return { kind: "failed", detail: "undecodable" }; }
      const w = state.live?.wallet ?? "approve";
      if (w === "decline") return { kind: "declined" };
      if (w === "fail") return { kind: "failed", detail: "walkthrough" };
      return { kind: "submitted", signature: PRETEND_SIGNATURE };
    },
    confirmationFetcher: async () => {
      await wait(1200);
      const chain = state.live?.chain ?? "confirmed";
      if (chain === "never") return { ok: true, state: "pending" };
      if (chain === "expired") return { ok: true, state: "expired" };
      return { ok: true, state: chain === "failed" ? "failed" : "confirmed" };
    },
  };
}
