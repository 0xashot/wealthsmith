/**
 * One real read of the Kamino USDC reserve, for the walkthrough gallery — a copy of the read-only mainnet
 * capture the tests use (suggestions/fixtures/realKaminoUsdcRead). It carries no rate: the gallery adds
 * the measured and published figures each state calls for. GENERATED — do not edit by hand.
 */
import type { KlendDirectUsdcRawRead } from "../suggestions/klendDirectUsdcMarketData";

/** The reserve's own last-update slot at the capture. */
export const WALKTHROUGH_KAMINO_MARKET_READ_SLOT = 475877504;

export const WALKTHROUGH_KAMINO_MARKET_READ: KlendDirectUsdcRawRead = {
  "identity": {
    "marketAddress": "7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF",
    "reserveAddress": "D6q6wuQSrifJKZYpR1M8R4YawnLDtDsMmWM1NbBmgJ59",
    "liquidityMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "cTokenMint": "B8V6WVjPxW1UGwVDfxH2d2r8SyT4cqn7dQRK6XneVa7D",
    "klendProgramId": "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD",
    "cluster": "mainnet-beta"
  },
  "apy": {
    "utilizationRatio": 0.885706,
    "supplyAprRatio": 0,
    "supplyApyRatio": 0,
    "borrowAprRatio": 0,
    "borrowApyRatio": 0,
    "protocolTakeRatePct": 10,
    "referralFeeBps": 0,
    "rateCurveWellFormed": true,
    "supplierFarmBound": true,
    "rewardStreamsResolved": true,
    "rewardApyPct": 0
  },
  "slotDuration": {
    "measuredMs": null,
    "observationSlot": null,
    "windowsAgree": false
  },
  "capacity": {
    "depositLimitRaw": "1000000000000000",
    "totalSupplySf": "188972244439561379473761539270498",
    "totalAvailableAmountRaw": "18785729315124",
    "borrowedAmountSf": "167373954095724025408576521375350"
  },
  "availability": {
    "reserveStatus": 0,
    "reserveVersion": 1,
    "reserveEmergencyMode": 0,
    "blockCtokenUsage": 0,
    "marketEmergencyMode": 0,
    "marketPermissioningAuthority": "11111111111111111111111111111111",
    "marketPermissionedOps": 0
  },
  "reserveSourceSlot": 475877523,
  "marketSourceSlot": 475877523,
  "observedAt": "2026-11-30T19:20:57.713Z",
  "assetDecimals": 6,
  "realizedRate": null
};
