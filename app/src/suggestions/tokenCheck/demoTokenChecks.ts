/**
 * demoTokenChecks — REAL facts, recorded 2026-12-03 from CoinGecko (the source then) by wealthsmith-port/tools/cg-record-demo.mts
 * through the server's own normalizer. Demo Mode shows these instead of asking the server (it has no key).
 * Re-record before the hackathon video so ages and 24h figures are current. The last token is deliberately unknown.
 */
import type { TokenCheckFacts } from "./tokenCheckContracts";

export const DEMO_TOKEN_CHECK_RECORDED_AT = "2026-12-03T08:23:43.374Z";

const RECORDED: readonly TokenCheckFacts[] = [
  {
    "mint": "So11111111111111111111111111111111111111112",
    "found": true,
    "symbol": "SOL",
    "name": "Wrapped SOL",
    "trustScore": 89.6103896103896,
    "verified": true,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 4350909,
    "top10Pct": 59.9157,
    "liquidityUsd": 17947091.2465,
    "firstTradedAt": "2026-05-01T00:00:00.000Z",
    "volume24hUsd": 132259737.58028327,
    "buys24h": 187263,
    "sells24h": 184828,
    "observedAt": "2026-12-03T08:23:43.374Z",
    "coin": {
      "rank": 7,
      "marketCapUsd": 39668492249,
      "volume24hUsd": 3741294316,
      "priceUsd": 66.91,
      "high24hUsd": 72.83,
      "low24hUsd": 66.22,
      "circulatingSupply": 592890862.977868,
      "totalSupply": 638589192.1884921
    }
  },
  {
    "mint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "found": true,
    "symbol": "USDC",
    "name": "USD Coin",
    "trustScore": 79.22077922077922,
    "verified": true,
    "mintAuthority": "active",
    "freezeAuthority": "active",
    "honeypot": null,
    "holderCount": 9631736,
    "top10Pct": 37.4483,
    "liquidityUsd": 17947091.2465,
    "firstTradedAt": "2026-05-01T00:00:06.000Z",
    "volume24hUsd": 86837162.2270542,
    "buys24h": 44190,
    "sells24h": 51801,
    "observedAt": "2026-12-03T08:23:43.374Z",
    "coin": {
      "rank": 5,
      "marketCapUsd": 68483681870,
      "volume24hUsd": 14156365189,
      "priceUsd": 0.9991,
      "high24hUsd": 0.999617,
      "low24hUsd": 0.999053,
      "circulatingSupply": 68545383326.303764,
      "totalSupply": 68556831358.31898
    }
  },
  {
    "mint": "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    "found": true,
    "symbol": "USDT",
    "name": "USDT",
    "trustScore": 79.22077922077922,
    "verified": true,
    "mintAuthority": "active",
    "freezeAuthority": "active",
    "honeypot": null,
    "holderCount": 2960096,
    "top10Pct": 61.1866,
    "liquidityUsd": 3067939.0216,
    "firstTradedAt": "2024-03-20T03:23:17.000Z",
    "volume24hUsd": 12093278.204423899,
    "buys24h": 93378,
    "sells24h": 83064,
    "observedAt": "2026-12-03T08:23:43.374Z",
    "coin": {
      "rank": 3,
      "marketCapUsd": 173015017162,
      "volume24hUsd": 53442465703,
      "priceUsd": 0.99849,
      "high24hUsd": 0.999257,
      "low24hUsd": 0.99844,
      "circulatingSupply": 173276606018.82547,
      "totalSupply": 178743554720.0062
    }
  },
  {
    "mint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    "found": true,
    "symbol": "Bonk",
    "name": "Bonk",
    "trustScore": 61.99613636363637,
    "verified": true,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 1021285,
    "top10Pct": 40.5426,
    "liquidityUsd": 205832.3551,
    "firstTradedAt": "2023-01-05T08:16:55.000Z",
    "volume24hUsd": 857812.5463325448,
    "buys24h": 12947,
    "sells24h": 13633,
    "observedAt": "2026-12-03T08:23:43.374Z"
  },
  {
    "mint": "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    "found": true,
    "symbol": "$WIF",
    "name": "dogwifhat",
    "trustScore": 84.00000000000001,
    "verified": true,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 264846,
    "top10Pct": 45.2906,
    "liquidityUsd": 3773736.5759,
    "firstTradedAt": "2023-11-20T20:10:04.000Z",
    "volume24hUsd": 291288.8866873472,
    "buys24h": 5089,
    "sells24h": 5319,
    "observedAt": "2026-12-03T08:23:43.374Z"
  },
  {
    "mint": "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN",
    "found": true,
    "symbol": "TRUMP",
    "name": "OFFICIAL TRUMP",
    "trustScore": 87.01298701298701,
    "verified": true,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 693932,
    "top10Pct": 87.9734,
    "liquidityUsd": 3591123.1516,
    "firstTradedAt": "2025-01-18T00:17:38.000Z",
    "volume24hUsd": 3217515.8124112333,
    "buys24h": 18848,
    "sells24h": 19054,
    "observedAt": "2026-12-03T08:23:43.374Z"
  },
  {
    "mint": "8GgEJE1ujS52C6TeStRSauqLYa5HFxFUUx2s7Lzkpump",
    "found": true,
    "symbol": "Chubby",
    "name": "The Goodest Boy",
    "trustScore": 45.45454545454545,
    "verified": false,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 1,
    "top10Pct": 100,
    "liquidityUsd": 1486.5638,
    "firstTradedAt": "2026-12-02T10:39:01.000Z",
    "volume24hUsd": 2255.0848094763,
    "buys24h": 30,
    "sells24h": 29,
    "observedAt": "2026-12-03T08:23:43.374Z"
  },
  {
    "mint": "BqscMS3Kvdhp8oUSwSRBWwqstfCruyMoYVWowqB3pump",
    "found": true,
    "symbol": "$CAT",
    "name": "CATECOIN",
    "trustScore": 42.857142857142854,
    "verified": false,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 2,
    "top10Pct": 100,
    "liquidityUsd": 571.6327,
    "firstTradedAt": "2026-12-02T11:17:45.000Z",
    "volume24hUsd": 374.9734466998,
    "buys24h": 22,
    "sells24h": 20,
    "observedAt": "2026-12-03T08:23:43.374Z"
  },
  {
    "mint": "35Kv7XK83172amaa75erRbxuihA1eiAhGjiery2Wpump",
    "found": true,
    "symbol": "$AURA",
    "name": "AURACOIN",
    "trustScore": 13.636363636363635,
    "verified": false,
    "mintAuthority": "revoked",
    "freezeAuthority": "revoked",
    "honeypot": null,
    "holderCount": 13,
    "top10Pct": 99.9637,
    "liquidityUsd": 1.9085,
    "firstTradedAt": "2026-12-02T10:32:09.000Z",
    "volume24hUsd": 740.5552673346999,
    "buys24h": 207,
    "sells24h": 184,
    "observedAt": "2026-12-03T08:23:43.374Z"
  },
  {
    "mint": "WSdemoUnknownToken1111111111111111111111111",
    "found": false,
    "symbol": null,
    "name": null,
    "trustScore": null,
    "verified": null,
    "mintAuthority": null,
    "freezeAuthority": null,
    "honeypot": null,
    "holderCount": null,
    "top10Pct": null,
    "liquidityUsd": null,
    "firstTradedAt": null,
    "volume24hUsd": null,
    "buys24h": null,
    "sells24h": null,
    "observedAt": "2026-12-03T08:23:43.374Z"
  }
];

const WSOL = "So11111111111111111111111111111111111111112";
/**
 * The recorded facts as our server would answer them TODAY (free sources since 2026-12-29): no trust score; coin facts
 * for SOL only, without rank, volume across exchanges or the 24h range; none for USDC and USDT.
 */
export const DEMO_TOKEN_CHECKS: readonly TokenCheckFacts[] = RECORDED.map((f) => {
  const { coin, ...rest } = f;
  const served: TokenCheckFacts = { ...rest, trustScore: null };
  return f.mint === WSOL && coin ? { ...served, coin: { ...coin, rank: null, volume24hUsd: null, high24hUsd: null, low24hUsd: null } } : served;
});
