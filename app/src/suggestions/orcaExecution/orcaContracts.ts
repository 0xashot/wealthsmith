/**
 * orcaContracts — the Orca Whirlpool lane's request and plan (2026-12-15, orcaExecutionDecision).
 *
 * Two actions on a Whirlpool position the wallet ALREADY HOLDS, its price range kept:
 *   withdraw  take out a share of the position's liquidity (basis points; 10,000 = all) and collect its unclaimed fees,
 *             in ONE transaction. All (Max) also collects any rewards owed and closes the position (its rent returns).
 *             A partial withdrawal never closes.
 *   add       put more of the pool's two tokens into the same position: one amount is given, the other follows from
 *             the pool's price and the position's range (outside the range only one token goes in). Never more than
 *             the caller's limits (spare funds only — the browser states them, the server never exceeds them).
 *
 * The caller names the POSITION (its account), the action, the wallet, and the share or the amount. Everything else —
 * the pool, its vaults and tokens, the tick arrays, the rewards, where the tokens go — is read from the chain by the
 * server; a caller naming any of them is refused.
 */
export const ORCA_EXECUTION_ENABLED_KEY = "ORCA_EXECUTION_ENABLED" as const;
/** Shorter than a blockhash's life: the user reads and approves inside this window. Same as every other lane. */
export const ORCA_PLAN_TTL_MS = 25_000;
/** The most a plan may spend on network fees (lamports) — base fee plus priority. A guard, not a price. */
export const ORCA_MAX_NETWORK_FEE_LAMPORTS = 5_000_000n; // 0.005 SOL
/** Every action is ONE transaction (one approval, one Ledger confirmation). */
export const ORCA_MAX_TRANSACTIONS = 1;
/** One route for both actions (the Hubble shape), on the execution server and the Vite dev proxy. */
export const ORCA_EXECUTE_ROUTE = "/api/orca-execute" as const;
export const ORCA_WITHDRAW_ALL_BPS = 10_000;
/**
 * How far the pool's price may move between the plan and the chain, in basis points — Orca's own default and the
 * room Meteora Add uses. Withdraw: each token's floor is the estimate less this. Add: each token's cap is the estimate
 * plus this, and never above the caller's limit.
 */
export const ORCA_SLIPPAGE_BPS = 100;

/** The only written-in addresses: programs and wrapped SOL. Everything else is read from the chain. */
export const ORCA_WHIRLPOOL_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
export const ORCA_MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const ORCA_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const ORCA_TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const ORCA_WSOL_MINT = "So11111111111111111111111111111111111111112";

export type OrcaAction = "withdraw" | "add";
export type OrcaAddSides = "both" | "a_only" | "b_only";

/** A token as the instructions need it: its mint, the token program that owns the mint, its decimals. */
export interface OrcaToken {
  mint: string;
  program: string;
  decimals: number;
}

export interface OrcaWithdrawRequest {
  actionId: string;
  walletPublicKey: string;
  /** The position account (the row's `orcaPosition.position`). */
  position: string;
  action: "withdraw";
  /** Share of the position's liquidity, in basis points: 1–10,000. 10,000 also closes the position. */
  bps: number;
}

export interface OrcaAddRequest {
  actionId: string;
  walletPublicKey: string;
  position: string;
  action: "add";
  /** "quote": the amounts only, nothing is built. "plan": the transaction, checked and simulated. */
  mode: "quote" | "plan";
  /** One token's amount in base units (the other follows), or Max: as much as the limits allow. */
  input: { side: "a" | "b"; raw: string } | { max: true };
  /** The most of each token that may go in, base units — SPARE FUNDS ONLY (orcaAmounts.orcaAddLimits). */
  limits: { a: string; b: string };
}

export type OrcaRequest = OrcaWithdrawRequest | OrcaAddRequest;

/** An Add's amounts: what is expected to go in, and the most that may (the instruction's caps). Base units. */
export interface OrcaAddQuote {
  position: string;
  tokenA: OrcaToken;
  tokenB: OrcaToken;
  /** Which tokens the range takes at the pool's price now. */
  sides: OrcaAddSides;
  /** The estimate per token — the typed side is exactly what was typed. */
  amountA: string;
  amountB: string;
  /** The caps (estimate plus ORCA_SLIPPAGE_BPS, never above the limits) — exactly what the instruction carries. */
  maxA: string;
  maxB: string;
  /** The liquidity the instruction adds. "0" only for a Max quote with nothing spare. */
  liquidity: string;
}

/** One reward the plan collects (Max only): its slot in the pool, its token and the pool's vault for it. */
export interface OrcaRewardExpectation {
  index: number;
  mint: string;
  program: string;
  vault: string;
  decimals: number;
}

/** What every instruction of the plan is checked against (orcaVerification). Built by the server from the chain. */
export interface OrcaExpectation {
  walletPublicKey: string;
  action: OrcaAction;
  /** The position account — the Whirlpool program's PDA ["position", positionMint]; re-derived by the rules. */
  position: string;
  /** The position's NFT mint and the token program that owns it (classic or Token-2022 — decides which close). */
  positionMint: string;
  positionMintProgram: string;
  whirlpool: string;
  tokenA: OrcaToken;
  tokenB: OrcaToken;
  /** The pool's own token vaults (read from the pool account; the program itself refuses any other). */
  vaultA: string;
  vaultB: string;
  /** The position's range and the pool's tick spacing — the two tick-array addresses are re-derived from them. */
  tickLower: number;
  tickUpper: number;
  tickSpacing: number;
  /** Exactly the liquidity the decrease / increase instruction carries (base units, u128). */
  liquidity: string;
  withdraw: {
    bps: number;
    /** True only for 10,000 bps: the plan also collects the rewards below and closes the position. */
    closes: boolean;
    /** The floors the decrease instruction carries. */
    minA: string;
    minB: string;
    /** Rewards collected before the close. Always empty for a partial withdrawal. */
    rewards: OrcaRewardExpectation[];
  } | null;
  add: {
    /** The caps the increase instruction carries — and, for a SOL side, exactly what is wrapped. */
    maxA: string;
    maxB: string;
  } | null;
}

export interface OrcaPlan {
  planId: string;
  actionId: string;
  action: OrcaAction;
  position: string;
  whirlpool: string;
  /** Exactly one unsigned v0 transaction, base64. */
  transactions: string[];
  /** Withdraw: the share asked for and whether the position closes. Null for add. */
  bps: number | null;
  closes: boolean;
  /**
   * Withdraw: what the simulation paid out per token (liquidity share plus fees; SOL already unwrapped), then any
   * rewards. Empty for add.
   */
  receive: Array<{ mint: string; raw: string; decimals: number; /** USD per token, when known. Display only. */ priceUsd: number | null; kind: "pool_token" | "reward" }>;
  /** Withdraw: the part of `receive` that is unclaimed fees, as estimated at build time; null when it could not be read. */
  fees: { a: string; b: string } | null;
  /** Add: the amounts and caps the plan was built for. Null for withdraw. */
  quote: OrcaAddQuote | null;
  /** Add: what the simulation took per token (base units). Empty for withdraw. */
  spend: Array<{ mint: string; raw: string; decimals: number; priceUsd: number | null }>;
  /** Add: where the pool's price sits against the range — "in" earns fees; outside earns nothing until it returns. */
  range: "in" | "below" | "above";
  solPriceUsd: number | null;
  networkFeeLamports: string;
  /** The wallet's SOL change in the simulation (lamports, signed). */
  solDeltaLamports: string;
  expectation: OrcaExpectation;
  expiresAt: string;
  verificationVersion: string;
}
