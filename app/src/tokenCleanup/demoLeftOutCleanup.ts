/**
 * demoLeftOutCleanup — Demo Mode's Sell and Burn cards, from the same uncounted demo tokens the token check shows
 * ($CAT, $AURA, Chubby, an unknown token) and their recorded dispositions. Nothing here calls anything.
 */
import type { WalletPosition } from "../wallet/walletPosition";
import { DEMO_TOKEN_CHECK_LEFT_OUT } from "../suggestions/tokenCheck/demoTokenCheckPositions";
import { TOKEN_CLEANUP_SUGGESTIONS_ENABLED } from "../suggestions/tokenCleanup/tokenCleanupContracts";
import { DEMO_LEFT_OUT_DISPOSITIONS } from "./leftOutDispositions";
import { buildLeftOutCleanupRail, solPriceFromPositions, withLeftOutCleanup } from "./leftOutCleanupRail";

export function withDemoLeftOutCleanup<R extends Parameters<typeof withLeftOutCleanup>[0]>(rail: R, positions: readonly WalletPosition[]): R {
  if (!TOKEN_CLEANUP_SUGGESTIONS_ENABLED) return rail;
  return withLeftOutCleanup(rail, buildLeftOutCleanupRail({
    leftOut: DEMO_TOKEN_CHECK_LEFT_OUT,
    dispositions: DEMO_LEFT_OUT_DISPOSITIONS,
    solPriceUsd: solPriceFromPositions(positions),
    generatedAt: "2026-12-02T12:00:00.000Z",
    demo: true,
  }));
}
