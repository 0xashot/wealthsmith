/**
 * lidoBackingOverride — REVIEW SURFACES ONLY (the swap walkthrough). Lido's backing per stSOL for the swap review's
 * "Below Lido's backing" row (2026-12-18), given instead of the live one: a sample figure, or null for "the read failed".
 *
 * Undefined (no provider — every product page) → the live figure from our server (useMarketData). A Demo Mode review
 * without a provider uses the backing its exit card was built with (LstExitFooter → LstLegRunner's `demoLidoBacking`,
 * the Demo rail's sample), else shows no row: Demo has no live figures (review 2026-12-18).
 */
import { createContext } from "react";
import type { LidoBackingFigure } from "../../suggestions/marketData/marketDataContracts";

export const LidoBackingOverrideContext = createContext<LidoBackingFigure | null | undefined>(undefined);
