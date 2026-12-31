/**
 * GoldPortfolioStage — the Portfolio page for one pretend wallet with every gold switch on (/testing/gold): the real charts and
 * the real Liquid Assets table, laid out as RealWalletPortfolio lays them out, beside the real suggestions panel. It is
 * GoldRailStage with another page body, so its guard holds here too: nothing is drawn while a real wallet is connected.
 *
 * NO REQUEST LEAVES THE FRAME for our server: what it would say about each token (the token check) is given by the case, a
 * token the app does not count cannot be sold by anyone, and every other question to it is answered "not available". Only
 * ever installed inside a case's own frame.
 */
import { useEffect } from "react";
import LiquidAssetsCard from "../../components/LiquidAssetsCard";
import PortfolioStakedAssets from "../../components/PortfolioStakedAssets";
import PageHeader from "../../components/PageHeader";
import PortfolioAllocationDonuts from "../../components/PortfolioAllocationDonuts";
import { PORT_DEPLOYMENT_TITLE } from "../../state/approvedCopy";
import { walletSolLamportsOf } from "../../suggestions/stakeExecution/stakeAmountEntry";
import { DEMO_TOKEN_CHECKS } from "../../suggestions/tokenCheck/demoTokenChecks";
import type { TokenCheckFacts } from "../../suggestions/tokenCheck/tokenCheckContracts";
import { APPROVED_GOLD_MINT } from "../../wallet/goldClass";
import { TOKEN_2022_PROGRAM_ID } from "../../wallet/token2022PositionAssessment";
import { positionDisplaySymbol, type WalletPosition } from "../../wallet/walletPosition";
import { getLiquidPositions, getStakedPositions } from "../../wallet/walletSummary";
import { rwaGalleryPaxg } from "../rwaTargetTestingScenarios";
import GoldRailStage, { type GoldStageSetup } from "./GoldRailStage";

/** PAXG that cannot be moved, or that the app cannot tell about: the row as the wallet read leaves it. Goes in `wallet.others`. */
export function paxgRow(tokens: number, state: "frozen" | "paused" | "hook_unresolved"): WalletPosition {
  return { ...rwaGalleryPaxg(tokens)[0], tokenProgram: TOKEN_2022_PROGRAM_ID, transferabilityState: state, withdrawalState: state === "frozen" ? "currently_unavailable" : state === "paused" ? "emergency_paused" : "unresolved", liquidValueUsd: state === "hook_unresolved" ? null : 0 } as WalletPosition;
}

/** What the token check would say about PAXG, made up: nothing to warn about. A case changes the figures it is about. */
export const PAXG_CHECK: Omit<TokenCheckFacts, "observedAt"> = {
  mint: APPROVED_GOLD_MINT, found: true, symbol: "PAXG", name: "PAX Gold", trustScore: null, verified: true, mintAuthority: "active", freezeAuthority: "active",
  honeypot: null, holderCount: 4200, top10Pct: 38, liquidityUsd: 640_000, firstTradedAt: null, volume24hUsd: 310_000, buys24h: 420, sells24h: 390,
};

/** Made-up 24 hour changes, for tokens that have a price. */
const CHANGE_24H: Record<string, number> = { SOL: -1.2, USDC: 0, PAXG: 0.6, GLDx: 0.6, XAUt0: 0.5, BONK: 3.1, WIF: -2.4, JUP: 1.8, JLP: 0.3 };
const withChange = (p: WalletPosition): WalletPosition => ({ ...p, change24hPct: p.valueUsd == null ? null : CHANGE_24H[positionDisplaySymbol(p)] ?? null });
/** What the quote server says about a token nobody trades: the clean-up offers to burn it. */
const NO_ROUTE = { status: "no_valid_route", methodologyVersion: "gold-testing", candidates: [], blockingReasons: [], selectedProviderId: null, selectionBasis: null, expiresAt: null };

export interface GoldPortfolioSetup extends GoldStageSetup {
  /** What the server says about PAXG. null: it says nothing, so the row does not open. Default: PAXG_CHECK. */
  paxgCheck?: Partial<TokenCheckFacts> | null;
  /** What it says about other tokens the case adds. SOL, USDC and the well-known ones have recorded answers. */
  checks?: TokenCheckFacts[];
  /** The token check fails for every token. A number: it fails until Try Again has been pressed that many times, then answers. */
  checksFail?: boolean | number;
  /** Opens this token's row by itself, by the name in the row. */
  openRow?: string;
  /**
   * Staked-SOL tokens with no price, as the wallet read sets them apart (splitCountedPositions, `unpriced`): in no total,
   * and not in `wallet.others`. With these, or with a staking token among the wallet's own, the page has its Staked Assets table too.
   */
  unpriced?: WalletPosition[];
}

function answerForServer(paxg: GoldPortfolioSetup["paxgCheck"], checks: TokenCheckFacts[] = [], fail: boolean | number = false): void {
  const real = window.fetch.bind(window);
  // Counted by presses, not requests: the page asks more than once by itself (the PAXG test, a re-mounted effect).
  let presses = 0;
  document.addEventListener("click", (e) => { if ((e.target as HTMLElement | null)?.closest?.(".token-check__retry")) presses++; }, true);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
    if (!url.pathname.startsWith("/api/")) return real(input, init);
    if (url.pathname === "/api/swap-quote") return new Response(JSON.stringify(NO_ROUTE), { status: 200, headers: { "content-type": "application/json" } });
    if (url.pathname !== "/api/token-check") return new Response("{}", { status: 503 });
    // After a press: slow enough to see Try Again greyed while the answer is on its way.
    if (presses > 0) await new Promise((r) => setTimeout(r, 1200));
    if (fail === true || (typeof fail === "number" && presses < fail)) return new Response("{}", { status: 503 });
    const observedAt = new Date().toISOString();
    const known: TokenCheckFacts[] = [...DEMO_TOKEN_CHECKS, ...checks, ...(paxg === null ? [] : [{ ...PAXG_CHECK, ...paxg, observedAt }])];
    const asked = new Set((url.searchParams.get("mints") ?? "").split(","));
    return new Response(JSON.stringify({ schemaVersion: 1, generatedAt: observedAt, tokens: known.filter((f) => asked.has(f.mint)) }), { status: 200, headers: { "content-type": "application/json" } });
  };
}

/** Presses the token's row once its check has arrived. */
function OpenRow({ symbol }: { symbol: string }) {
  useEffect(() => {
    const timer = setInterval(() => {
      const row = document.querySelector<HTMLElement>(`tr[aria-label^="Token check for ${symbol}:"], tr[aria-label^="Token check for ${symbol}."]`);
      if (!row) return;
      clearInterval(timer);
      row.click();
    }, 250);
    return () => clearInterval(timer);
  }, [symbol]);
  return null;
}

/** Called once per frame, by the case's own `render`. */
export function goldPortfolio({ paxgCheck, checks, checksFail, openRow, unpriced = [], ...setup }: GoldPortfolioSetup) {
  answerForServer(paxgCheck, checks, checksFail);
  const stage: GoldStageSetup = {
    ...setup,
    ...(paxgCheck?.honeypot ? { goldSellBlocked: true } : {}),
    body: ({ positions, completeness, loading }) => (
      <>
        <PageHeader header={{ title: "Portfolio" }} />
        {/* Called, not mounted: the slices are worked out while the gold class is on (PortfolioTestingPage.tsx). */}
        {PortfolioAllocationDonuts({ positions: loading ? [] : positions, loading, completeness })}
        <section className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE} aria-busy={loading || undefined}>
          <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>
          <LiquidAssetsCard positions={loading ? [] : getLiquidPositions(positions).map(withChange)} leftOut={loading ? [] : setup.leftOut?.positions} loading={loading} completeness={completeness} />
          {/* Staked Assets, as RealWalletPortfolio lays it out — only for a case that holds a staking token. Demo: no wallet is reached. */}
          {(unpriced.length > 0 || getStakedPositions(positions).length > 0) && (
            <PortfolioStakedAssets positions={loading ? [] : getStakedPositions(positions)} unpriced={loading ? [] : unpriced} loading={loading} completeness={completeness} walletSol={walletSolLamportsOf(getLiquidPositions(positions))} demo />
          )}
        </section>
        {openRow && <OpenRow symbol={openRow} />}
      </>
    ),
  };
  return <GoldRailStage setup={stage} />;
}
