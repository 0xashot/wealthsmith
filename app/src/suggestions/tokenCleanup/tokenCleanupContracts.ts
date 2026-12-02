/**
 * tokenCleanupContracts — what the browser asks the server for, and what comes back, when tokens WealthSmith does
 * not count are cleared out of a wallet (Long Tail hackathon, decided by Ashot 2026-12-02). Shared by the server
 * lane and the app, so neither can drift.
 *
 *   burn   — every unit of each named token is burned, and its now-empty account is closed. The account's rent
 *            (about 0.002 SOL each) comes back to the wallet. For a token with no market, or one worth less than
 *            selling it would cost.
 *   close  — the account is already empty (its tokens were just sold): it is only closed, for its rent.
 *
 * The caller names an action, a wallet and the TOKENS (mints). It never names an account, an amount, an owner or a
 * destination: the server finds the wallet's own accounts for each token, burns their whole balance, and the rent
 * always goes back to the wallet that signs. Amounts are raw integers as decimal strings, never floats.
 */

/**
 * OFF SWITCH (app side): false hides the Sell and Burn cards and the drawer's Sell / Burn button everywhere. The server
 * has its own (BURN_EXECUTION_ENABLED, default off), and the sales run on the swap switch.
 */
export const TOKEN_CLEANUP_SUGGESTIONS_ENABLED = true;

/** Burns and closes as many accounts as one transaction comfortably holds. More tokens → more transactions. */
export const TOKEN_CLEANUP_MAX_MINTS = 8;

export type TokenCleanupKind = "burn" | "close";

export interface TokenCleanupRequest {
  actionId: string;
  kind: TokenCleanupKind;
  walletPublicKey: string;
  /** The tokens to burn (or whose emptied accounts to close). 1…TOKEN_CLEANUP_MAX_MINTS, no repeats. */
  mints: string[];
}

/** One of the wallet's token accounts this acts on. */
export interface TokenCleanupAccount {
  address: string;
  mint: string;
  /** The token program that owns the account: classic SPL Token or Token-2022. */
  programId: string;
  /** Raw units burned from it. "0" for a close. */
  amountRaw: string;
  decimals: number;
  /** The SOL the account holds (its rent), which comes back to the wallet when it is closed. */
  lamports: string;
}

export interface TokenCleanupTerms {
  kind: TokenCleanupKind;
  accounts: TokenCleanupAccount[];
  /** Σ lamports of the closed accounts: what comes back to the wallet, before the fee. */
  reclaimLamports: string;
  /** The network fee, read from the transaction's own compute budget. */
  networkFeeLamports: string;
  /** SOL's USD price when the plan was built. DISPLAY ONLY — nothing is checked against it. */
  solPriceUsd?: number | null;
}

export interface TokenCleanupVerification {
  /** Signed change of the wallet's SOL in simulation, in lamports (reclaim − fee: positive). */
  simulatedWalletDeltaLamports: string;
  checkedAt: string;
  methodologyVersion: string;
}

export interface TokenCleanupPlan {
  planId: string;
  actionId: string;
  /** base64, unsigned. The wallet signs and sends it; nobody else can. */
  unsignedTransaction: string;
  terms: TokenCleanupTerms;
  verification: TokenCleanupVerification;
  lastValidBlockHeight: number;
  builtAt: string;
  expiresAt: string;
}

/** One token in the Burn review (the card's, or a drawer's Burn button). */
export interface BurnReviewToken {
  mint: string;
  symbol: string;
  iconUrl: string | null;
  /** "2,400,000 CAT". */
  amountText: string;
  amountRaw: string;
  decimals: number;
  /** Why it is burned, in a word or two: "No market", "Can't be sold", "Worth <$0.01". */
  reasonText: string;
}

/** What the Burn review shows. */
export interface BurnReview {
  id: string;
  tokens: BurnReviewToken[];
  /** SOL's price, for the dollar figure under "Back to your wallet". */
  solPriceUsd: number | null;
  /** Demo Mode's card: the confirm step states figures without asking the server, and Approve is unavailable. */
  demo?: boolean;
}

/** PURE. The wallet's SOL change for these terms, to the lamport: every closed account's lamports back, less the fee. */
export function expectedCleanupWalletDelta(terms: Pick<TokenCleanupTerms, "reclaimLamports" | "networkFeeLamports">): bigint | null {
  if (!/^[0-9]+$/.test(terms.reclaimLamports) || !/^[0-9]+$/.test(terms.networkFeeLamports)) return null;
  return BigInt(terms.reclaimLamports) - BigInt(terms.networkFeeLamports);
}
