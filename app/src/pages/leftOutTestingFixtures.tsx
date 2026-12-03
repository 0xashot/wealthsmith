/**
 * leftOutTestingFixtures — the /testing gallery's "Uncounted Tokens" tab (Long Tail hackathon, 2026-12-02): every case
 * of the Trim and Burn suggestions for tokens WealthSmith does not count, so each can be opened and walked.
 *
 *   rails      the production rail with the Trim / Burn cards — 1 token, several, more than one transaction holds
 *   steps      every state of the burn and close confirm steps, and the one-token Trim's success screen with
 *              Close Accounts, rendered from props (states after signing only happen on a real chain)
 *   table      Liquid Assets with the uncounted demo tokens: each row's drawer, with its Trim or Burn button
 *
 * SAFETY: fixture-only. The cards carry the Demo Mode flag, so their confirm steps never ask a server or a wallet;
 * the quotes come from the offline demo quote, computed from each action.
 */
import type { ReactNode } from "react";
import RealWalletSuggestionsRail from "../components/RealWalletSuggestionsRail";
import LiquidAssetsCard from "../components/LiquidAssetsCard";
import SwapConfirmSheet from "../components/swapExecution/SwapConfirmSheet";
import { TokenCleanupConfirmSheet, demoPlan, type CleanupToken } from "../components/tokenCleanup/TokenCleanupFlowSection";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";
import type { SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import type { SwapExecutionTerms } from "../suggestions/swapExecution/executionContracts";
import type { ExecutionPhase } from "../suggestions/swapExecution/executionLifecycle";
import type { TokenCleanupFailureKey } from "../suggestions/tokenCleanup/tokenCleanupClient";
import type { TokenCleanupKind } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import type { TokenCleanupPhase } from "../suggestions/tokenCleanup/tokenCleanupFlow";
import { CLOSE_ACTION_LABEL, closeAfterSellIntro } from "../suggestions/tokenCleanup/tokenCleanupCopy";
import { demoAssessment } from "../suggestions/swapQuote/demoSwapQuote";
import { DEMO_TOKEN_CHECK_LEFT_OUT } from "../suggestions/tokenCheck/demoTokenCheckPositions";
import { demoWalletPositions } from "../state/demoWalletPositions";
import { getLiquidPositions } from "../wallet/walletSummary";
import type { WalletPosition } from "../wallet/walletPosition";
import { buildLeftOutCleanupRail, solPriceFromPositions, withLeftOutCleanup, type LeftOutDisposition } from "../tokenCleanup/leftOutCleanupRail";
import { buildTrimWalkthroughRail } from "./endToEndTestingFixtures";
import { DEMO_LEFT_OUT_DISPOSITIONS } from "../tokenCleanup/leftOutDispositions";

export interface LeftOutGalleryCase { key: string; label: string; node: ReactNode; wide?: boolean }

const noop = () => {};
const SOL_PRICE = solPriceFromPositions(demoWalletPositions);
/** A real finalized mainnet signature, so the Solscan links in the after-approval states resolve. */
const SIGNATURE = "3oxRM1QrjMfCTiC2FZW15rXRKzKQomcogEP77C9aBcds9DKCXWwNcZrLwkSKKfYMZxQbzFpeuiTZmiF1gYpKv7r8";

/** Offline quotes for ANY uncounted token sold for USDC, computed from the action's own dollar amount. */
const galleryFetcher: SwapQuoteFetcher = async (action) => {
  const a = demoAssessment(action, Date.now());
  return a ? { ok: true, assessment: a } : { ok: false, error: "unavailable" };
};

/** A made-up uncounted token (base58 mint, 6 decimals) for the cases the demo holdings do not have. */
const token = (id: string, symbol: string, uiAmount: number, mint: string): WalletPosition => ({
  id: `gallery-${id}`, source: "wallet", type: "token", symbol, name: "Unknown token", mint,
  amount: String(Math.round(uiAmount * 1_000_000)), uiAmount, decimals: 6,
} as WalletPosition);
const MOOD = token("mood", "MOOD", 1_250_000, "TestTrimMood11111111111111111111111111111111");
const sell = (usd: number): LeftOutDisposition => ({ kind: "sell", expectedUsd: usd });
const burn = (reason: "no_market" | "no_route" | "worth_less", valueUsd: number | null = null): LeftOutDisposition => ({ kind: "burn", reason, valueUsd });

function rail(leftOut: readonly WalletPosition[], dispositions: ReadonlyMap<string, LeftOutDisposition>): RailSuggestions {
  const extra = buildLeftOutCleanupRail({ leftOut, dispositions, solPriceUsd: SOL_PRICE, generatedAt: new Date().toISOString(), demo: true });
  return {
    cards: extra.cards, reviewDetailsById: extra.reviewDetailsById, contributionReviewById: {}, stableYieldReviewById: {},
    swapActionById: extra.swapActionById, burnReviewById: extra.burnReviewById, swapQuoteFetcher: galleryFetcher,
    available: extra.cards.length > 0, loading: false,
  };
}

const [CAT, AURA, CHUBBY, UNKNOWN] = DEMO_TOKEN_CHECK_LEFT_OUT;

/** The walkthrough's three-token Trim, built by the real pipeline, with Chubby joined by the real merge. */
function joinedRail(): RailSuggestions {
  const extra = buildLeftOutCleanupRail({ leftOut: [CHUBBY], dispositions: DEMO_LEFT_OUT_DISPOSITIONS, solPriceUsd: SOL_PRICE, generatedAt: new Date().toISOString(), demo: true });
  return { ...withLeftOutCleanup(buildTrimWalkthroughRail("three"), extra), swapQuoteFetcher: galleryFetcher };
}
const TEN = Array.from({ length: 10 }, (_, i) => token(`burn${i}`, `JUNK${i + 1}`, 1_000 * (i + 1), `TestBurnJunk${String.fromCharCode(65 + i)}111111111111111111111111111111`));

const RAILS: Array<{ key: string; label: string; rail: RailSuggestions }> = [
  { key: "demo", label: "Demo Mode's set: Trim 1 token (Chubby, ~$0.62) + Burn 3 ($CAT can't be sold, $AURA worth <$0.01, an unknown token with no market)", rail: rail(DEMO_TOKEN_CHECK_LEFT_OUT, DEMO_LEFT_OUT_DISPOSITIONS) },
  { key: "trim2", label: "Trim 2 tokens (the select step) + Burn 1", rail: rail([CHUBBY, MOOD, CAT], new Map([[CHUBBY.mint as string, sell(0.62)], [MOOD.mint as string, sell(14.2)], [CAT.mint as string, burn("no_route")]])) },
  { key: "joined", label: "A wallet that already has a Trim (BONK, WIF, MOBY): Chubby joins it — the card is the Trim's own, the review gains a row", rail: joinedRail() },
  { key: "trim1", label: "Trim only, 1 token — straight to its terms, then Close Accounts after the sale", rail: rail([MOOD], new Map([[MOOD.mint as string, sell(14.2)]])) },
  { key: "burn1", label: "Burn only, 1 token", rail: rail([AURA], new Map([[AURA.mint as string, burn("worth_less", 0.00004)]])) },
  { key: "burn10", label: "Burn 10 tokens — one transaction holds 8; the review says 2 wait for next time", rail: rail(TEN, new Map(TEN.map((p) => [p.mint as string, burn("no_market")]))) },
];

const BURN_TOKENS: CleanupToken[] = [CAT, AURA, UNKNOWN].map((p) => ({ mint: p.mint as string, symbol: p.symbol, amountRaw: p.amount as string, decimals: 6 }));
const CLOSE_TOKENS: CleanupToken[] = [{ mint: CHUBBY.mint as string, symbol: "Chubby" }];

function sheet(kind: TokenCleanupKind, phase: TokenCleanupPhase, opts: { failure?: TokenCleanupFailureKey; signature?: string; demo?: boolean } = {}): ReactNode {
  const tokens = kind === "burn" ? BURN_TOKENS : CLOSE_TOKENS;
  const plan = phase === "preparing" || phase === "failed" ? null : demoPlan(kind, tokens, SOL_PRICE);
  return (
    <TokenCleanupConfirmSheet kind={kind} phase={phase} tokens={tokens} plan={plan} failure={opts.failure ?? null} signature={opts.signature ?? null}
      onApprove={noop} onCancel={noop} onRetry={noop} onDone={noop} demo={opts.demo === true} subpage={false} />
  );
}

const FAILURES: Array<[TokenCleanupFailureKey, string, boolean]> = [
  ["disabled", "Switched off (BURN_EXECUTION_ENABLED is not \"true\")", false],
  ["protected_token", "A token on our approved list (never burned)", false],
  ["not_fungible", "An NFT or other whole-unit item", false],
  ["frozen", "Frozen by its issuer", false],
  ["not_found", "The wallet no longer holds it", false],
  ["verification_failed", "The plan didn't match what was asked", false],
  ["expired", "The details aged out — Refresh", false],
  ["declined", "Declined in the wallet — Close alone, as a declined swap", false],
  ["submit_failed", "The wallet couldn't send it", false],
  ["reverted", "The network rejected it (with the transaction link)", true],
  ["confirm_timeout", "Sent, not yet confirmed (with the transaction link)", true],
  ["not_landed", "Expired before it landed — Try Again", true],
  ["unavailable", "Couldn't be prepared right now", false],
];

/** The one-token Trim of an uncounted token, landed: the success screen offers Close Accounts. */
const CHUBBY_TERMS: SwapExecutionTerms = {
  inputSymbol: "Chubby", inputMint: CHUBBY.mint as string, inputAmountRaw: CHUBBY.amount as string, inputAmountTokens: "310000", inputAmountUsd: 0.62,
  outputSymbol: "USDC", outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", expectedOutputTokens: "0.619566", expectedOutputUsd: 0.6196,
  minimumOutputTokens: "0.616468", minimumOutputUsd: 0.6165, priceImpactPct: 0.02, slippageBps: 50, estimatedTotalCostUsd: 0.0104,
  estimatedNetworkFeeUsd: 0.01, providerId: "jupiter", providerName: "Jupiter",
};

export const LEFT_OUT_GALLERY_CASES: LeftOutGalleryCase[] = [
  ...RAILS.map((r) => ({ key: `rail_${r.key}`, label: `Smith AI — ${r.label}`, node: <RealWalletSuggestionsRail rail={r.rail} railLabel={r.label} /> })),
  {
    key: "table",
    label: "Liquid Assets with the uncounted demo tokens (page 2) — open a row: Chubby's drawer has Trim, the others Burn; SOL, USDC, BONK and WIF have none",
    node: <LiquidAssetsCard positions={getLiquidPositions(demoWalletPositions)} leftOut={[...DEMO_TOKEN_CHECK_LEFT_OUT]} tokenCheckDemo />,
    wide: true,
  },
  {
    key: "trim_success_close",
    label: "One-token Trim landed — the success screen offers Close Accounts",
    node: (
      <SwapConfirmSheet phase={"confirmed" as ExecutionPhase} terms={CHUBBY_TERMS} failure={null} signature={SIGNATURE} receivedTokens="0.619566" onCancel={noop} onDone={noop}
        followUp={{ label: CLOSE_ACTION_LABEL, note: closeAfterSellIntro(1), onClick: noop }} />
    ),
  },
  { key: "burn_preparing", label: "Burn — preparing the transaction", node: sheet("burn", "preparing") },
  { key: "burn_ready", label: "Burn — ready to approve", node: sheet("burn", "ready") },
  { key: "burn_ready_demo", label: "Burn — ready, in Demo Mode (Approve unavailable)", node: sheet("burn", "ready", { demo: true }) },
  { key: "burn_awaiting", label: "Burn — waiting for the wallet", node: sheet("burn", "awaiting_wallet") },
  { key: "burn_confirming", label: "Burn — confirming", node: sheet("burn", "confirming", { signature: SIGNATURE }) },
  { key: "burn_confirmed", label: "Burn — complete", node: sheet("burn", "confirmed", { signature: SIGNATURE }) },
  ...FAILURES.map(([failure, label, signed]) => ({ key: `burn_${failure}`, label: `Burn failed — ${label}`, node: sheet("burn", "failed", { failure, ...(signed ? { signature: SIGNATURE } : {}) }) })),
  { key: "close_ready", label: "Close Accounts (after a Trim) — ready to approve", node: sheet("close", "ready") },
  { key: "close_confirmed", label: "Close Accounts — complete", node: sheet("close", "confirmed", { signature: SIGNATURE }) },
  { key: "close_not_empty", label: "Close Accounts failed — the account still holds tokens", node: sheet("close", "failed", { failure: "not_empty" }) },
];
