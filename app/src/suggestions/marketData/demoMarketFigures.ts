/**
 * demoMarketFigures — DEMO MODE AND REVIEW SURFACES ONLY. Sample market figures for the sample wallet,
 * with the same standing as Demo's sample balances and sample prices: they illustrate the product and
 * are never shown to a connected wallet. The real-wallet rail takes its figures from useMarketData and
 * nowhere else; nothing on that path imports this file (checked by LMD-8).
 *
 * The values are the mainnet readings of 2026-11-30, so Demo looks like the real thing did that day.
 */
import { NATIVE_STAKE_VOTE_ACCOUNT } from "../stakeExecution/nativeStakeVerification";
import { JITOSOL_MINT, type LiveMarketFigures } from "./marketDataContracts";

const DEMO_OBSERVED_AT = "2026-11-30T17:00:00.000Z";

export const DEMO_LIVE_MARKET_FIGURES: LiveMarketFigures = {
  network: { slotMs: 214.6, epoch: 1101, epochSeconds: 92_700, observedAt: DEMO_OBSERVED_AT },
  nativeStaking: { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct: 4.82, commissionPct: 5, rewardEpoch: 1100, observedAt: DEMO_OBSERVED_AT },
  jitoSol: { mint: JITOSOL_MINT, apyPct: 4.93, observedAt: DEMO_OBSERVED_AT },
  // 14 hours left in the sample epoch — the same figure the walkthrough's sample plans carry.
  epochEndsInSeconds: 50_400,
  // Lido's backing per stSOL as read on 2026-12-18 (state account, computed in epoch 1109) — the stSOL exit's sample.
  lidoBacking: { solPerStSol: 1.296277, computedInEpoch: 1109, observedAt: DEMO_OBSERVED_AT },
};
