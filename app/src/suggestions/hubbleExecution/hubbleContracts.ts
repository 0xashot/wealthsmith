/**
 * hubbleContracts — the Hubble exit lane's request and plan (2026-12-15, hubbleDecision AMENDED 2026-12-15).
 *
 * Three actions on a Hubble loan the wallet ALREADY HOLDS (the exit direction only — never a deposit or a borrow):
 *   repay     pay back `amountRaw` USDH (the program caps an over-repay at the actual debt). Any USDH the wallet
 *             lacks is converted from its USDC 1:1 through Hubble's own swap module (the PSM, `psm_mint`) in the
 *             SAME transaction.
 *   withdraw  take out ALL the loan's collateral, every token, in one transaction — only when the debt is 0.
 *   close     both in one transaction: (any PSM conversion) + repay the whole debt (plus a small buffer) + withdraw
 *             all collateral. What the exit card ends in when the loan has debt.
 *
 * The caller names the loan (its UserMetadata account), the action and — for repay only — the amount. Everything else
 * (the market, the vaults, the collateral, the PSM, where the tokens go) is read from the chain by the server.
 */
export const HUBBLE_EXECUTION_ENABLED_KEY = "HUBBLE_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves inside this window. Same as every other lane. */
export const HUBBLE_PLAN_TTL_MS = 25_000;
/** The most a plan may spend on network fees (lamports) — base fee plus priority. A guard, not a price. */
export const HUBBLE_MAX_NETWORK_FEE_LAMPORTS = 5_000_000n; // 0.005 SOL
/** Every action is ONE transaction (one approval) — Hubble's own app does a full exit the same way. */
export const HUBBLE_MAX_TRANSACTIONS = 1;
/** The route on the execution server (and the Vite dev proxy). */
export const HUBBLE_EXECUTE_ROUTE = "/api/hubble-execute" as const;

/** Program ids and the two stablecoin mints are the only written-in addresses; everything else is read from the chain. */
export const HUBBLE_PROGRAM_ID = "HubbLeXBb7qyLHt3x7gvYaRrxQmmgExb7fCJgDqFuB6T";
export const USDH_MINT = "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
/* USDH and USDC both have 6 decimals; the PSM converts 1:1 in base units (less its mint fee, read live). SOL is
   collateral index 0 (Hubble's CollateralToken enum), withdrawn as wrapped SOL and unwrapped in the same transaction. */

export type HubbleAction = "repay" | "withdraw" | "close";

export interface HubbleRequest {
  actionId: string;
  walletPublicKey: string;
  /** The loan: its UserMetadata account (the row's `hubbleLoan.metadata`). */
  metadata: string;
  action: HubbleAction;
  /** Repay only: USDH to repay, in base units (6 decimals), as a decimal string. Absent for withdraw / close. */
  amountRaw?: string;
}

/** One collateral token the plan withdraws: everything the loan holds of it. Read from the chain. */
export interface HubbleCollateralExpectation {
  /** Hubble's collateral index (the `collateral: u8` argument; also its slot in the vault tables). */
  index: number;
  mint: string;
  /** The program's vault for this token (borrowingVaults.collateralVaults[index]) — where it comes FROM. */
  vault: string;
  decimals: number;
  /** Exactly what the withdraw instruction carries (base units). */
  raw: string;
}

/** The PSM conversion (USDC → USDH, 1:1 less the mint fee) a repay needs when the wallet's USDH falls short. */
export interface HubblePsmExpectation {
  /** The PSM reserve — the program's PDA ["PSM", USDC mint]; re-derived by the rules. */
  reserve: string;
  /** The market the PSM reserve belongs to (its own field) and that market's global config. */
  market: string;
  globalConfig: string;
  vault: string;
  treasuryVaultOtherStable: string;
  /** USDH's mint authority (the PSM market's). */
  usdhMintAuthority: string;
  /** USDC in (base units) — exactly what `psm_mint` carries. */
  amountRaw: string;
  /** The fee the PSM charges, in USDC base units (0 when its mint fee is 0, as measured 2026-12-15). Display only. */
  feeRaw: string;
}

/** What every instruction of the plan is checked against (hubbleVerification). Built by the server from the chain. */
export interface HubbleExpectation {
  walletPublicKey: string;
  action: HubbleAction;
  metadata: string;
  /** The loan's own market (userMetadata.borrowingMarketState) and what the market names. */
  market: string;
  globalConfig: string;
  borrowingVaults: string;
  stablecoinMintAuthority: string;
  burningVault: string;
  burningVaultAuthority: string;
  collateralVaultsAuthority: string;
  /** The price account the program reads on a withdraw (globalConfig.scopePrices). */
  scopePrices: string;
  /** Repay / close: exactly what `repay_loan` carries. Null for withdraw. */
  repayRaw: string | null;
  /** The PSM conversion in front of the repay, or null when the wallet's USDH covers it (and always for withdraw). */
  psm: HubblePsmExpectation | null;
  /** Withdraw / close: every token the loan holds, each withdrawn whole. Empty for repay. */
  collateral: HubbleCollateralExpectation[];
}

export interface HubblePlan {
  planId: string;
  actionId: string;
  action: HubbleAction;
  metadata: string;
  market: string;
  /** Exactly one unsigned v0 transaction, base64. */
  transactions: string[];
  /** Repay / close: what pays the debt. Null for withdraw. */
  repay: {
    /** The amount the repay instruction carries (the program takes at most the debt). */
    amountRaw: string;
    /** The debt as read when the plan was built (base units), and what the simulation left. */
    debtRaw: string;
    debtAfterRaw: string | null;
    /** What the simulation took from the wallet (base units). USDC only when the PSM converted a shortfall. */
    usdhSpentRaw: string;
    usdcSpentRaw: string;
    /** The PSM's fee on the conversion (USDC base units); "0" when none. */
    psmFeeRaw: string;
  } | null;
  /** Withdraw / close: the collateral that comes back (SOL already unwrapped). Empty for repay. */
  receive: Array<{ index: number; mint: string; raw: string; decimals: number; /** USD per token, when known. Display only. */ priceUsd: number | null }>;
  solPriceUsd: number | null;
  networkFeeLamports: string;
  /** The wallet's SOL change in the simulation (lamports, signed): the fee and new token accounts out, SOL collateral in. */
  solDeltaLamports: string;
  expectation: HubbleExpectation;
  expiresAt: string;
  verificationVersion: string;
}
