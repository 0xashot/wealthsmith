/**
 * tokenCleanupCopy — every word of Burn and of closing emptied accounts. Kept with the feature (not in approvedCopy.ts),
 * like the token check's, so it can be removed in one go. Drafted 2026-12-02; not yet reviewed by Ashot.
 */
import type { TokenCleanupFailureKey } from "./tokenCleanupClient";
import type { TokenCleanupKind } from "./tokenCleanupContracts";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/* ---- the Sell card (a Trim of tokens we don't count) ---------------------- */
export const SELL_CARD_TITLE = (n: number) => `Trim ${n} ${plural(n, "token", "tokens")} we don't count`;
export const SELL_CARD_DESCRIPTION = (n: number) =>
  `WealthSmith doesn't count ${n === 1 ? "this token" : "these tokens"} in your totals, but ${n === 1 ? "it" : "they"} can still be sold. Selling turns ${n === 1 ? "it" : "them"} into USDC, then closes the empty ${plural(n, "account", "accounts")} so the SOL ${n === 1 ? "it holds comes" : "they hold come"} back too.`;
export const sellCardImpact = (usd: number | null) => (usd == null ? "Swap to USDC" : `Swap ~${usd < 0.01 ? "<$0.01" : `$${usd.toFixed(2)}`} to USDC`);
export const SELL_REVIEW_REASON = (n: number) => n === 1
  ? "This token isn't on WealthSmith's approved list, so it's left out of your totals. A live quote says it can be sold for USDC for more than selling costs. You approve the sale in your wallet; afterwards one more approval closes the emptied account and returns its SOL."
  : "These tokens aren't on WealthSmith's approved list, so they're left out of your totals. A live quote says each can be sold for USDC for more than selling costs. You approve each sale in your wallet; afterwards one more approval closes the emptied accounts and returns their SOL.";

/* ---- the Burn card ------------------------------------------------------- */
export const BURN_CARD_TITLE = (n: number) => `Burn ${n} ${plural(n, "token", "tokens")} we can't sell`;
export const BURN_CARD_DESCRIPTION = (n: number) =>
  `${n === 1 ? "This token has" : "These tokens have"} no market or ${n === 1 ? "is" : "are"} worth less than selling would cost. Burning ${n === 1 ? "it" : "them"} clears your wallet and returns the SOL ${n === 1 ? "its account holds" : "their accounts hold"}.`;
export const burnCardImpact = (solText: string) => `Get ~${solText} SOL back`;
export const BURN_ACTION_LABEL = "Burn";
/** The drawer's button for a token that can be sold: its review is a Trim (Ashot, 2026-12-02). */
export const SELL_ACTION_LABEL = "Trim";

/* ---- the Burn review ----------------------------------------------------- */
export const BURN_REVIEW_TITLE = (n: number) => `Burn ${n} ${plural(n, "token", "tokens")}`;
export const BURN_REVIEW_INTRO = (n: number) => n === 1
  ? "WealthSmith doesn't count this token, and it can't be sold for more than selling would cost. Burning removes it from your wallet for good and closes its account, so the SOL the account holds comes back to you."
  : "WealthSmith doesn't count these tokens, and none of them can be sold for more than selling would cost. Burning removes them from your wallet for good and closes their accounts, so the SOL each account holds comes back to you.";
export const BURN_REVIEW_TOKENS_LABEL = "Tokens";
export const BURN_REVIEW_BACK_LABEL = "Back to your wallet";
export const BURN_REASON_NO_MARKET = "No market";
export const BURN_REASON_NO_ROUTE = "Can't be sold";
export const burnReasonWorthLess = (usdText: string) => `Worth ${usdText}`;
export const BURN_MORE_LATER = (n: number) => `${n} more ${plural(n, "token", "tokens")} next time — one transaction holds up to 8.`;

/* ---- the confirm step ---------------------------------------------------- */
export const cleanupSubpageTitle = (kind: TokenCleanupKind, n: number) =>
  kind === "burn" ? `Burn ${n} ${plural(n, "Token", "Tokens")}` : `Close ${n} ${plural(n, "Account", "Accounts")}`;
export const CLEANUP_TOKENS_LABEL = (kind: TokenCleanupKind) => (kind === "burn" ? "Tokens burned" : "Accounts closed");
export const CLEANUP_BACK_LABEL = "Back to your wallet";
export const CLEANUP_BACK_INFO_LABEL = "What comes back";
export const CLEANUP_BACK_INFO =
  "Every token account holds a small amount of SOL to exist on Solana. Closing the account returns it to you.";
export const cleanupCompleteLabel = (kind: TokenCleanupKind) => (kind === "burn" ? "Burned" : "Closed");
export const cleanupCompleteTitle = (kind: TokenCleanupKind) => (kind === "burn" ? "Burn Complete" : "Accounts Closed");
export const cleanupCompleteNote = (kind: TokenCleanupKind, n: number, solText: string) =>
  kind === "burn"
    ? `${n} ${plural(n, "token", "tokens")} burned and ${plural(n, "its account", "their accounts")} closed. ~${solText} SOL is back in your wallet.`
    : `${n} empty ${plural(n, "account", "accounts")} closed. ~${solText} SOL is back in your wallet.`;

/* ---- closing the accounts a sale emptied (end of the sell run) ------------ */
export const closeAfterSellTitle = (n: number) => `Close ${n} empty ${plural(n, "account", "accounts")}`;
export const closeAfterSellIntro = (n: number) =>
  `The ${plural(n, "token you sold leaves an empty account", "tokens you sold leave empty accounts")} in your wallet. Closing ${plural(n, "it", "them")} returns the SOL ${plural(n, "it holds", "they hold")}: one more approval.`;
export const CLOSE_ACTION_LABEL = "Close Accounts";

/* ---- failures ------------------------------------------------------------ */
export function cleanupFailureCopy(kind: TokenCleanupKind, failure: TokenCleanupFailureKey): { title: string; desc: string } {
  const what = kind === "burn" ? "burn" : "close";
  switch (failure) {
    case "disabled": return { title: "Not Available Yet", desc: `In-app ${what} isn't switched on yet. Nothing was sent.` };
    case "protected_token": return { title: "Can't Burn This Token", desc: "This token is on WealthSmith's approved list, so it's never burned. Nothing was sent." };
    case "not_fungible": return { title: "Can't Burn This Item", desc: "This looks like an NFT or another whole-unit item, which may be worth something no market shows. Nothing was sent." };
    case "frozen": return { title: "Token Frozen", desc: "Its issuer has frozen this token in your wallet, so it can't be burned or closed. Nothing was sent." };
    case "not_empty": return { title: "Account Not Empty", desc: "This account still holds tokens, so it can't simply be closed. Nothing was sent." };
    case "not_found": return { title: "Token Not Found", desc: "Your wallet no longer holds this token. Nothing was sent." };
    case "verification_failed": return { title: "Couldn't Verify", desc: "The transaction didn't match what was asked for, so it wasn't offered. Nothing was sent." };
    case "expired": return { title: "Details Expired", desc: "These details are no longer current. Refresh to get new ones." };
    case "declined": return { title: "Declined in Wallet", desc: "You declined the request in your wallet. Nothing was sent." };
    case "submit_failed": return { title: "Not Sent", desc: "Your wallet couldn't send the transaction. Nothing was sent." };
    case "reverted": return { title: "Didn't Go Through", desc: "The network rejected the transaction. Your tokens are unchanged; only the network fee was charged." };
    case "confirm_timeout": return { title: "Still Pending", desc: "The transaction was sent but isn't confirmed yet. It may still complete — check it on Solscan before trying again." };
    case "not_landed": return { title: "Didn't Land", desc: "The transaction expired before the network took it. Nothing moved; you can try again." };
    case "unavailable":
    default: return { title: "Not Available Right Now", desc: `The ${what} couldn't be prepared right now. Nothing was sent; try again in a moment.` };
  }
}
