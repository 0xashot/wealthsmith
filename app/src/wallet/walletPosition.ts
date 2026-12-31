/**
 * Read-only wallet portfolio-discovery model + approved token mint registry.
 *
 * These are the WealthSmith MVP-approved token mints (canonical, public Solana
 * mint addresses — verifiable on-chain / block explorers). Classification of a
 * recognized LST as a "staked" asset is based ONLY on this mapping; unrecognized
 * mints fall back to a generic token (never inferred as an LST/protocol position).
 *
 * READ-ONLY: this data comes from RPC reads of the connected publicKey only. No
 * USD value and no APY are invented — `valueUsd`/`apy` stay null until an approved
 * pricing/APY source exists.
 */
import { APPROVED_GOLD_MINT, APPROVED_GOLD_TOKEN, isGoldClassEnabled } from "./goldClass";

/** One underlying token leg of a composite position (for scope-B USD valuation). */
export interface PositionLeg {
  mint: string;
  /** Human (ui) amount of this leg the wallet effectively holds. */
  uiAmount: number;
  /** "long" = held/collateral (adds value); "debt" = borrowed (subtracts). */
  side?: "long" | "debt";
}

/** A Hubble loan's execution identity (hubble.ts). Amounts are base units as decimal strings. */
export interface HubbleLoanIdentity {
  /** The loan account (UserMetadata) — what Repay / Withdraw name. */
  metadata: string;
  /** Its borrowing market (userMetadata.borrowingMarketState). */
  market: string;
  /** USDH owed, base units (6 decimals), the pending (redistributed + stability-fee) part included. */
  debtRaw: string;
  /**
   * Every collateral token the loan holds (deposited + inactive + pending redistributed — what a full withdrawal takes),
   * by Hubble's collateral index. `mint` / `decimals` / `symbol` are null when the SDK does not know the token (the
   * server resolves the mint from the chain); `raw` is always exact.
   */
  collateral: Array<{ index: number; mint: string | null; raw: string; decimals: number | null; symbol: string | null }>;
}

/**
 * An Orca Whirlpool row's own position (orcaWhirlpools.ts), for its in-app Withdraw / Add and its exit card
 * (orcaExecutionDecision, 2026-12-15). TAGGED BY VENUE and kept apart from `lpPosition`, which is Meteora's: nothing
 * that reads a Meteora position can ever pick up an Orca row. Amounts are base units as decimal strings; the server
 * re-reads all of it from the chain before building anything.
 */
export interface OrcaPositionIdentity {
  venue: "orca_whirlpool";
  /** The position account — what Withdraw / Add name. */
  position: string;
  /** The position's NFT mint (a BUNDLED position: the bundle's mint) and the token program that owns it, when read. */
  positionMint: string;
  positionMintProgram: string | null;
  whirlpool: string;
  /** The position's price range (tick indexes) and the pool's tick spacing. */
  tickLower: number;
  tickUpper: number;
  tickSpacing: number;
  /** The position's liquidity and the pool's sqrt price (Q64.64) as last read — what the dialogs' instant figures use. */
  liquidity: string;
  sqrtPrice: string;
  /** The pool's two tokens, in the pool's own order (A, B) — the same order as the row's `legs`. */
  tokenA: { mint: string; program: string; decimals: number };
  tokenB: { mint: string; program: string; decimals: number };
  /** Where the pool's price sits against the range: "in" earns fees; "below" / "above" earn nothing until it returns. */
  range: "in" | "below" | "above";
  /** Held inside a position bundle: no in-app action (Manage only). */
  bundled: boolean;
  /** Locked on Orca (a lock record exists): it cannot be withdrawn from; no in-app action (Manage only). */
  locked: boolean;
}

/**
 * A wallet's staked JUP, as read from its escrow and the program's locker (jupStake.ts, 2026-12-17). Amounts are base
 * units (6 decimals) as decimal strings. Kept apart from every other identity: only the staked-JUP row carries it.
 */
export interface JupStakeIdentity {
  /** The wallet's escrow account — where the stake sits. */
  escrow: string;
  /** Staked, or leaving in a full unstake. */
  amountRaw: string;
  /** In separate (partial) unstakes started on Jupiter. Their dates are not read. */
  partialRaw: string;
  /** True: staked. False: a full unstake is running or finished (`unlockAt`). */
  maxLock: boolean;
  /** When a full unstake ends, unix seconds. Null while staked — the program leaves an old date there. */
  unlockAt: number | null;
  /** How long an unstake started now takes (the locker's setting). */
  waitSeconds: number;
  /** All the JUP staked with the program — behind the row's ESTIMATED rate only (jupStakeEstimatedApyPct). Null: not known. */
  totalStakedRaw: string | null;
}

/** Normalized read-only position (per the approved data model). */
export interface WalletPosition {
  id: string;
  source:
    | "wallet"
    | "jupiter"
    | "kamino"
    | "jito"
    | "sanctum"
    | "ondo"
    | "orca"
    | "raydium"
    | "meteora"
    | "hubble";
  type: "native" | "token" | "lst" | "stake" | "protocol";
  symbol: string;
  name?: string;
  mint?: string;
  amount: string;
  uiAmount?: number;
  decimals?: number;
  logoUri?: string;
  /** Approved icon path (assets/icons/token/*.svg) for known tokens. */
  icon?: string;
  /**
   * DISPLAY ONLY — what Jupiter's verified token list calls this exact mint, for a token the
   * approved registry does not know (see tokenListings.ts). `symbol` and `name` above are NOT
   * replaced: the engine reads them as identity, and a listing must never change how a
   * position is counted, classified or suggested. Read it through `positionDisplaySymbol` /
   * `positionDisplayName` on screens that name the row.
   */
  listing?: { symbol: string; name: string; iconUrl: string | null; meme?: boolean; stable?: boolean; source: "jupiter_verified" };
  protocol?: string;
  /**
   * SANCTUM-LIST ROWS ONLY (Sanctum Part 2, 2026-12-14): the list's program for the token — "SanctumSpl",
   * "SanctumSplMulti", "Spl", "SPool" (INF), "Lido" (stSOL). It says which Vetting group the token is reviewed in
   * (lstExitSuggestion) and whether it can be added to (lstSwapEntry).
   */
  lstProgram?: string;
  /**
   * SANCTUM-LIST ROWS ONLY: the token's own stake pool was read this epoch or the last and checked
   * (lstApy.stakePoolUsable: owned by a stake-pool program, its mint is this token, updated recently). Add needs it
   * (Ashot, 2026-12-14: "Healthy pools only"). Absent or false → Add is greyed.
   */
  lstPoolHealthy?: boolean;
  /** SANCTUM-LIST ROWS ONLY: the token's logo from Sanctum's list (https). The row shows it; on error, the generic icon. */
  logoUrl?: string;
  detection:
    | "direct_wallet_balance"
    | "recognized_lst_mint"
    | "protocol_api"
    | "native_stake"
    /**
     * Manually stated by the user (External Holdings — BTC/ETH held outside the
     * connected Solana wallet). NOT read or verified on-chain, so it must never
     * satisfy a check that requires a real wallet balance. Every existing
     * detection test is an equality check, so this value simply never matches —
     * manual assets stay out of the Suggestion Engine by construction.
     */
    | "manual_entry";
  /**
   * USD spot price per whole token, from an APPROVED price feed only (DefiLlama /
   * Jupiter — see tokenPrices.ts). Never invented. Undefined/null when no confident
   * price is available (the position then shows "—").
   */
  priceUsd?: number | null;
  /**
   * 24h price change in PERCENT (e.g. 2.1 = +2.1%), sourced from an APPROVED feed
   * only (Jupiter price v3 — see tokenPrices.ts). Never invented. Undefined/null
   * when no sourced figure is available (the row then shows "—").
   */
  change24hPct?: number | null;
  /**
   * USD value of the holding, set ONLY when sourced prices exist. For a plain
   * asset that's priceUsd × uiAmount; for a composite protocol/LP position it's the
   * sum of its `legs` (debt legs subtract). Stays null when any input is unpriced —
   * never estimated or defaulted to zero.
   */
  valueUsd?: number | null;
  /**
   * NO PRICE, AND EVERY SOURCE SAID SO (2026-12-30). `true` only when, on the read that built this row, every price
   * source asked for its mint ANSWERED and none of them had a price for it (tokenPrices.ts, `confirmedNoPrice`;
   * set by applyPrice). Absent, or anything but `true`: a source failed or timed out, or it is not known whether it
   * answered (a row stored before this field existed) — the row is then treated exactly as before 2026-12-30.
   * It travels with the row, so a reader of a stored row can decide later. Read by verifiedTokenIdentity.ts only.
   */
  noPriceConfirmed?: boolean;
  /**
   * Underlying token legs of a COMPOSITE protocol/LP position (scope B pricing):
   * each leg is priced by its own mint and summed. `side: "debt"` legs subtract
   * (e.g. a Hubble USDH loan). Absent for plain single-asset positions (which are
   * priced via the top-level mint instead). If ANY leg has no sourced price, the
   * whole position's valueUsd stays null ("—") — never a partial value.
   */
  legs?: PositionLeg[];
  /**
   * A Meteora LP position's fees earned and not yet claimed, read on chain (lpFeesEarned) — shown on its row in
   * place of an APY (decision 2026-12-11). `valueUsd` is filled by priceFeesEarned from sourced prices; null when
   * a fee token has no price.
   * AMENDED 2026-12-15 (orcaExecutionDecision): an Orca Whirlpool position carries it too (orcaWhirlpools.ts — the
   * fees it could collect now, from the pool's and its ticks' fee growth). Absent on an Orca row whose tick data
   * could not be read: a figure is never guessed.
   */
  feesEarned?: { legs: Array<{ mint: string; uiAmount: number }>; valueUsd: number | null };
  /**
   * A Meteora LP row's own position, for its in-app Withdraw (meteoraExecutionDecision, 2026-12-11): the pool type,
   * the position account and its pool (DLMM: the lb pair). One row per position. DAMM v1 (2026-12-11): the position
   * is the pool's LP mint (the wallet's LP tokens are the position).
   */
  lpPosition?: { poolType: "dlmm" | "damm_v2" | "damm_v1"; position: string; pool: string };
  /**
   * A Hubble loan row's own loan, for its in-app Repay / Withdraw and exit card (hubbleDecision AMENDED 2026-12-15):
   * the loan account (UserMetadata), its market, the debt and the collateral in BASE UNITS (raw, exact) — the row's
   * whole-token text and legs are display only. The server re-reads all of it from the chain before building anything.
   */
  hubbleLoan?: HubbleLoanIdentity;
  /**
   * An Orca Whirlpool row's own position (orcaExecutionDecision, 2026-12-15) — see OrcaPositionIdentity. An Orca row
   * NEVER carries `lpPosition`.
   */
  orcaPosition?: OrcaPositionIdentity;
  /**
   * The wallet's staked JUP (jupStake.ts, 2026-12-17). Its row is `type: "protocol"` with the JUP mint and no legs: it is
   * priced by its own mint and listed with Staked Assets. Its `apy` is always null — the row's estimate is separate.
   */
  jupStake?: JupStakeIdentity;
  /**
   * APY as a PERCENT (e.g. 5.24 = 5.24%), from an authoritative source only
   * (protocol SDK, on-chain rewards, approved APY API) — never invented. Null/
   * undefined when no sourced APY is available yet (shown as "—").
   */
  apy?: number | null;
  /**
   * Step 20B.1 — the ISO-8601 time the APY SOURCE OBSERVATION was made (not when WealthSmith fetched it).
   * OPTIONAL plumbing for the approved "source-provided observation timestamp" freshness path: no current APY
   * ingestion (`fetchLstApys` / Ondo) supplies it, so it stays undefined and APY freshness remains UNRESOLVED
   * (fail-closed for low-yield review). A future freshness-bearing integration may populate it. Never invented.
   */
  apyObservedAt?: string | null;
  /**
   * What a BORROWED position costs, as a PERCENT a year (e.g. 15 = 15%), read live from its protocol — a Hubble
   * loan's market stability fee (hubble.ts, 2026-12-14). A COST, never a yield: it is not `apy`, and nothing that
   * reads `apy` (earnings, low-yield review, deposits) may read it. Null/undefined when it could not be read.
   */
  borrowRatePct?: number | null;
  /**
   * A second, quieter line under the row's amount — a Hubble loan's debt ("190.5 USDH debt") under its collateral, or
   * "No debt" (Ashot, 2026-12-14: grey, the same style as the protocol name under the asset). Display only.
   */
  amountNote?: string;
  /** For protocol positions: whether it's supplied (collateral) or borrowed. */
  side?: "supplied" | "borrowed";
  /**
   * Review-only external Manage destination sourced at DETECTION time (e.g. a
   * native stake position → its validator's block-explorer page). Opens in a new
   * tab only — never a transaction or signature. Absent when there is no
   * position-specific destination (the UI may fall back to the approved protocol
   * app page, or show no Manage link at all — never an invented URL).
   */
  manageUrl?: string;
  /**
   * Read-only block-explorer destination for the asset row, when the default
   * (Solscan, by Solana mint) is not the right chain — e.g. a manually added
   * BTC/ETH holding, whose explorer is mempool.space / etherscan.io. Absent for
   * ordinary Solana positions, which derive their link from `mint`.
   */
  explorerUrl?: string;
  /**
   * Step 17A — existing-position enrichment for products that expose a recognized vs currently-liquid
   * split (e.g. Kamino Direct USDC lending). All optional and backward-compatible; a position without
   * them behaves exactly as before. `valueUsd` remains the recognized value for portfolio totals;
   * `liquidValueUsd` is the separately-verified currently-withdrawable value (never auto Safety Buffer).
   */
  recognizedValueUsd?: number | null;
  liquidValueUsd?: number | null;
  /** Step 17C — verified currently-withdrawable underlying token amount (for post-price liquid USD). */
  liquidUnderlyingAmount?: number;
  /** User/diagnostic withdrawal state, e.g. "fully_withdrawable" | "currently_unavailable" | "stale". */
  withdrawalState?: string;
  /** True when the position is visible for existing holders but is not a new-capital suggestion source. */
  existingPositionOnly?: boolean;
  /**
   * True when this Kamino Direct USDC position is held in the wallet's Kamino account (how Kamino's own
   * app and our in-app deposit hold it) — the kind an in-app withdrawal can reach. Absent for receipt
   * tokens held loose in the wallet, which it cannot.
   */
  kaminoAccountHeld?: boolean;
  /** Canonical economic-position dedup key — binds to the position (reserve+cTokenMint), not a label. */
  dedupeKey?: string;
  /** Approved product candidate id, when the position maps to one. */
  candidateId?: string;
  /**
   * Resolved identity of a Kamino lending market / curated vault position, from Kamino protocol data or the internal
   * registry — NOT a display name. Present for ANY curator (Steakhouse, Sentora, Allez Labs, Gauntlet, RockawayX, MEV
   * Capital, future curators); the buffer-vetting decision + card/modal copy resolve `productName`/`curator`/addresses
   * from here dynamically, never per-curator hardcoded. Canonical addresses are how a position is identified.
   */
  curatedLending?: {
    protocol: string;                       // e.g. "Kamino"
    productName: string;                    // resolved product/vault name, e.g. "Allez USDC"
    curator?: string | null;                // resolved curator, e.g. "Allez Labs"
    vaultAddress?: string | null;           // canonical curated-vault address
    marketAddress?: string | null;          // canonical lending-market address
    reserveAddress?: string | null;         // canonical reserve address
    detectionConfidence?: "high" | "medium" | "low";
  };
  /**
   * Step 17E — Token-2022 (Token Extensions) transferability hardening. All optional and backward-
   * compatible; a classic SPL (TOKEN_PROGRAM_ID) position leaves them undefined and behaves exactly as
   * before. `transferableRaw`/`unresolvedRaw` are null-vs-"0" distinct: null = transferability unresolved,
   * never zero-as-fact. `withdrawalState` (already above) carries the transferability signal into the
   * Safety Buffer classifier; `liquidValueUsd` carries the verified net-transferable USD.
   */
  tokenProgram?: string;
  /**
   * Set where the position is NAMED, and only for the approved gold mint while the gold class is switched on
   * (wallet/goldClass.ts). Absent on every other position. Read it through `isGoldPosition`, never directly: the
   * stamp alone does not make a row gold on a build whose switch is off.
   */
  assetClass?: "gold";
  nominalRaw?: string;
  recognizedRaw?: string;
  transferableRaw?: string | null;
  unavailableRaw?: string;
  withheldRaw?: string;
  unresolvedRaw?: string;
  /** e.g. "fully_transferable" | "frozen" | "non_transferable" | "hook_unresolved" | … */
  transferabilityState?: string;
  restrictionReasons?: string[];
  /**
   * Step 17G — supported-LST underlying-SOL normalization. Present only on supported `type: "lst"` rows;
   * all optional and backward-compatible. `valueUsd` REMAINS the market value (authoritative net worth);
   * `underlyingSolValueUsd` is analytical staking exposure only and never enters portfolio totals. Backing
   * is source-backed (SPL stake-pool ratio), never market-price-derived, never liquid native SOL.
   */
  marketValueUsd?: number | null;
  lstProductId?: string;
  underlyingSolLamports?: string | null;
  underlyingSolAmount?: number | null;
  underlyingSolValueUsd?: number | null;
  lstExchangeRateNumerator?: string | null;
  lstExchangeRateDenominator?: string | null;
  lstNormalizationState?: string;
  marketToBackingDifferenceUsd?: number | null;
  /**
   * Step 17F — native Solana stake lifecycle + lamport decomposition. Present only on `type: "stake"`
   * rows; all optional and backward-compatible. Critical accounting values live HERE on the canonical
   * model (not UI metadata). `valueUsd`/`recognizedValueUsd` = recognized total; `liquidValueUsd` =
   * ONLY the immediately-withdrawable portion (never active/activating/deactivating/locked/unresolved).
   */
  stakeLifecycleState?: string;
  stake?: NativeStakeSummary;
}

/** Step 17F — canonical native-stake lamport decomposition attached to a grouped stake position. */
export interface NativeStakeSummary {
  voteAccount: string | null;
  totalLamports: string;
  activeLamports: string;
  activatingLamports: string;
  deactivatingLamports: string;
  inactiveLamports: string;
  rentExemptReserveLamports: string;
  immediatelyWithdrawableLamports: string;
  closeOnlyWithdrawableLamports: string;
  requiredRemainingLamports: string;
  lockedLamports: string;
  unresolvedLamports: string;
  lifecycleSummary: string;
  withdrawalCapacitySummary: string;
  anyUnresolved: boolean;
  accountCount: number;
  stakeAccounts: string[];
  /**
   * Per stake account: its address, its whole balance (lamports) and what the wallet can do with it
   * NOW — "unstake" (active or activating), "withdraw" (cooled down) or "none" (still cooling, locked,
   * not fully controlled by this wallet, or not read freshly). Drives the Portfolio's in-app Unstake /
   * Withdraw; the server re-reads every account before it builds anything.
   */
  accounts?: NativeStakeAccountSummary[];
}

export interface NativeStakeAccountSummary {
  address: string;
  lamports: string;
  action: "unstake" | "withdraw" | "none";
  /**
   * Unstaked and still cooling down, in an account this wallet fully controls: nothing can be done until
   * the current epoch ends (`action` is "none"). The Portfolio shows it as "Unstaking".
   */
  cooling?: boolean;
  /**
   * Where this account is in its life, as the wallet read established it: "activating" (staked, not yet
   * active — it becomes active when the current epoch ends), "active", "deactivating" (unstaked, still
   * cooling down), "inactive" / "initialized_not_delegated" (not staked), or "unresolved". A plain fact
   * about the account, whoever controls it. Drives the status shown beside each stake in the Portfolio's
   * stake list. Absent from a read made before the server sent it.
   */
  state?: "active" | "activating" | "deactivating" | "inactive" | "initialized_not_delegated" | "unresolved";
}

/** SPL Token programs (constants — @solana/spl-token is not a dependency). */
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

interface TokenInfo {
  symbol: string;
  name: string;
  /** Approved icon path (resolved via iconRegistry). Optional — falls back to the
   *  generic token icon when there's no local asset. */
  icon?: string;
  type: "token" | "lst";
  /** Underlying protocol for LSTs (display only). */
  protocol?: string;
  /** Where the position is attributed for the "Source" column. */
  source: "wallet" | "jupiter" | "kamino" | "ondo" | "hubble";
  /** Decimals of the mint, where the entry records them (gold: read from the mint itself, fixture GC-6). */
  decimals?: number;
  /** Token program of the mint when it is not the classic one. */
  tokenProgram?: string;
  /** Set only for an asset that is its own class in the allocation (wallet/goldClass.ts). */
  assetClass?: "gold";
}

/**
 * Approved MVP token mint mapping (canonical public Solana mints). LSTs are
 * classified as staked/yield assets. Do not add speculative mappings.
 */
export const TOKEN_REGISTRY: Record<string, TokenInfo> = {
  // Stable / fungible tokens
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    symbol: "USDC",
    name: "USD Coin",
    icon: "assets/icons/token/usdc.svg",
    type: "token",
    source: "wallet",
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    symbol: "USDT",
    name: "Tether USD",
    icon: "assets/icons/token/usdt.svg",
    type: "token",
    source: "wallet",
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    symbol: "BONK",
    name: "Bonk",
    icon: "assets/icons/token/bonk.svg",
    type: "token",
    source: "wallet",
  },
  // dogwifhat — an approved meme/long-tail asset (Trim-only ownership; never staking/Capital Efficiency).
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    symbol: "WIF",
    name: "dogwifhat",
    icon: "assets/icons/token/wif.png",
    type: "token",
    source: "wallet",
  },
  // Jupiter (JUP) governance token — its own owner in productAssetOwnership (Step 24A; never a Trim candidate). NOT a meme
  // coin, NOT generic idle capital, NOT JupSOL (a different mint/identity).
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    symbol: "JUP",
    name: "Jupiter",
    icon: "assets/icons/token/jup.svg",
    type: "token",
    source: "wallet",
  },
  So11111111111111111111111111111111111111112: {
    symbol: "SOL",
    name: "Wrapped SOL",
    icon: "assets/icons/token/sol.svg",
    type: "token",
    source: "wallet",
  },
  // Hubble USDH — a crypto-collateralized stablecoin (non-yield-bearing; no APY).
  USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX: {
    symbol: "USDH",
    name: "USDH Stablecoin",
    // Jupiter's verified USDH logo, saved as PNG (Ashot, 2026-12-14).
    icon: "assets/icons/token/usdh.png",
    type: "token",
    protocol: "Hubble",
    source: "hubble",
  },
  // Ondo USDY — a Treasury-backed yield-bearing token (APY sourced separately).
  A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6: {
    symbol: "USDY",
    name: "Ondo US Dollar Yield",
    type: "token",
    protocol: "Ondo",
    source: "ondo",
  },
  // Recognized LSTs / staked assets
  jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v: {
    symbol: "JupSOL",
    name: "Jupiter Staked SOL",
    icon: "assets/icons/token/jupsol.svg",
    type: "lst",
    protocol: "Jupiter",
    source: "jupiter",
  },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: {
    symbol: "mSOL",
    name: "Marinade Staked SOL",
    icon: "assets/icons/token/msol.svg",
    type: "lst",
    protocol: "Marinade",
    source: "wallet",
  },
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: {
    symbol: "bSOL",
    name: "BlazeStake Staked SOL",
    icon: "assets/icons/token/bsol.svg",
    type: "lst",
    protocol: "BlazeStake",
    source: "wallet",
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    symbol: "JitoSOL",
    name: "Jito Staked SOL",
    icon: "assets/icons/token/jitosol.svg",
    type: "lst",
    protocol: "Jito",
    source: "wallet",
  },
};

/**
 * The approved gold token (wallet/goldClass.ts) — kept OUT of TOKEN_REGISTRY so that, while GOLD_CLASS_ENABLED is
 * false, nothing that reads the registry knows it.
 */
const GOLD_TOKEN_INFO: TokenInfo = {
  symbol: APPROVED_GOLD_TOKEN.symbol,
  name: APPROVED_GOLD_TOKEN.name,
  type: "token",
  source: "wallet",
  decimals: APPROVED_GOLD_TOKEN.decimals,
  tokenProgram: APPROVED_GOLD_TOKEN.tokenProgram,
  icon: "assets/icons/token/paxg.svg",
  assetClass: "gold",
};

/** An approved token by EXACT mint. The gold mint is approved only while the gold class is switched on. */
export function lookupMint(mint: string): TokenInfo | undefined {
  if (mint === APPROVED_GOLD_MINT) return isGoldClassEnabled() ? GOLD_TOKEN_INFO : undefined;
  return TOKEN_REGISTRY[mint];
}

/**
 * Does the row hold something? An amount above zero; and a Hubble row, whose amount is a phrase ("0.5 BTC",
 * "1 unrecognised token"), holds something when a collateral leg does (2026-12-14). One test for the completeness
 * assessment and for the count of assets with no price on the greyed Rebalance button.
 */
export function positionHoldsBalance(p: Pick<WalletPosition, "uiAmount" | "amount" | "source" | "legs">): boolean {
  return (typeof p.uiAmount === "number" && p.uiAmount > 0) || (typeof p.amount === "string" && /^[1-9]/.test(p.amount))
    || (p.source === "hubble" && !!p.legs?.some((l) => l.side !== "debt" && l.uiAmount > 0));
}

/** What a row is CALLED on screen: the verified listing's ticker when there is one, else the symbol. */
export function positionDisplaySymbol(p: Pick<WalletPosition, "symbol" | "listing">): string {
  return p.listing?.symbol ?? p.symbol;
}

/** The on-screen name: the verified listing's name when there is one, else the position's own. */
export function positionDisplayName(p: Pick<WalletPosition, "symbol" | "name" | "listing">): string {
  return p.listing?.name ?? p.name ?? p.symbol;
}

/** Short mint for unknown tokens, e.g. "9WzD…AWWM". */
export function shortMint(mint: string): string {
  return mint.length <= 8 ? mint : `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

/**
 * PURE. Marks every Sanctum-list row with whether its stake pool checked out on this read (lstApy's `healthyPools`).
 * Other rows are returned untouched.
 */
export function withLstPoolHealth<P extends Pick<WalletPosition, "source" | "mint">>(positions: readonly P[], healthyPools: ReadonlySet<string>): P[] {
  return positions.map((p) => (p.source === "sanctum" && typeof p.mint === "string" ? { ...p, lstPoolHealthy: healthyPools.has(p.mint) } : p));
}
