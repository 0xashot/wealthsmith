/**
 * tokenCleanupCopy — every word of Burn and of closing emptied accounts. Kept with the feature (not in approvedCopy.ts),
 * like the token check's, so it can be removed in one go. Drafted 2026-12-02; Reviewed and approved by Ashot 2026-12-14.
 */
import type { TokenCleanupFailureKey } from "./tokenCleanupClient";
import type { TokenCleanupKind } from "./tokenCleanupContracts";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/* ---- the Sell card (a Trim of tokens we don't count) ---------------------- */
/** Trim's own titles (trimSuggestion.ts): one token "Reduce X Exposure", several "Reduce Non-Core Exposure". */
export const SELL_CARD_TITLE = (n: number, symbol: string) => (n === 1 ? `Reduce ${symbol} Exposure` : "Reduce Non-Core Exposure");
/** Trim's sentence shape, said honestly: these tokens are not in the totals, so there is no portfolio share to quote. */
export const SELL_CARD_DESCRIPTION = (n: number, symbol: string, usdText: string | null) => n === 1
  ? `${symbol} isn\u2019t counted in your portfolio.${usdText ? ` Swap ${usdText} to USDC to clear it from your wallet.` : " Swap it to USDC to clear it from your wallet."}`
  : `${n} tokens aren\u2019t counted in your portfolio.${usdText ? ` Swap ${usdText} to USDC to clear them from your wallet.` : " Swap them to USDC to clear them from your wallet."}`;
/** Trim's card line: "Swap $0.62 of Chubby to USDC" / "Swap $14.82 of assets to USDC". */
export const sellCardImpact = (n: number, symbol: string, usdText: string | null) =>
  `Swap ${usdText ? `${usdText} of ` : ""}${n === 1 ? symbol : "assets"} to USDC`;

/* ---- the Burn card ------------------------------------------------------- */
export const BURN_CARD_TITLE = (n: number) => `Burn ${n} Low-Value ${plural(n, "Token", "Tokens")}`;
export const BURN_CARD_DESCRIPTION = (n: number) => n === 1
  ? "This token has no market or costs more to sell than it\u2019s worth. Permanently remove it to reclaim SOL from its token account."
  : "These tokens have no market or cost more to sell than they\u2019re worth. Permanently remove them to reclaim SOL from their token accounts.";
export const burnCardImpact = (solText: string) => `Get ~${solText} SOL back`;
export const BURN_ACTION_LABEL = "Burn";
/** The drawer's button for a token that can be sold: its review is a Trim (Ashot, 2026-12-02). */
export const SELL_ACTION_LABEL = "Trim";

/* ---- the Burn review ----------------------------------------------------- */
export const BURN_REVIEW_TITLE = "Burn Tokens";
/** Under the title, with the SOL that comes back: "… approximately 0.00612 SOL (~$0.92)." `usdText` is already "~$0.92" or "<$0.01". */
export const burnReviewIntro = (n: number, solText: string, usdText: string | null) =>
  `Permanently remove ${n === 1 ? "this token and close its token account" : "these tokens and close their token accounts"} to reclaim approximately ${solText} SOL${usdText ? ` (${usdText})` : ""}.`;
export const BURN_REVIEW_ASSETS_TITLE = "Involved assets";
export const BURN_REVIEW_REASON_HEADER = "Reason";
export const BURN_REVIEW_ESTIMATE_LABEL = "Estimated SOL returned";
/** The selector, laid out like Trim's (Ashot, 2026-12-03). */
export const BURN_SELECT_TITLE = "Select Tokens to Burn";
export const BURN_SELECT_INTRO = "Select the tokens to permanently remove from your wallet. Closing their token accounts returns SOL to you.";
export const burnSelectCta = (n: number) => `Burn ${n} ${plural(n, "Token", "Tokens")}`;
export const BURN_REVIEW_TOKENS_LABEL = "Tokens";
export const BURN_REASON_NO_MARKET = "No market";
export const BURN_REASON_NO_ROUTE = "Can't be sold";
export const burnReasonWorthLess = (usdText: string) => `Worth ${usdText}`;
export const BURN_MORE_LATER = (n: number) => `${n} more ${plural(n, "token", "tokens")} next time — one transaction holds up to 8.`;

/* ---- the confirm step ---------------------------------------------------- */
export const cleanupSubpageTitle = (kind: TokenCleanupKind, n: number) =>
  kind === "burn" ? "Review Burn" : `Close ${n} ${plural(n, "Account", "Accounts")}`;
export const CLEANUP_TOKENS_LABEL = (kind: TokenCleanupKind) => (kind === "burn" ? "You burn" : "Accounts closed");
export const CLEANUP_BACK_LABEL = "You receive";
export const CLEANUP_BACK_INFO_LABEL = "What comes back";
export const CLEANUP_BACK_INFO =
  "Every token account holds a small amount of SOL to exist on Solana. Closing the account returns it to you.";
export const CLEANUP_COMPLETE_RECEIVED_LABEL = "You received";
export const cleanupCompleteWhat = (kind: TokenCleanupKind, symbols: string) => `${kind === "burn" ? "Burned" : "Closed"}: ${symbols}`;
export const cleanupCompleteTitle = (kind: TokenCleanupKind) => (kind === "burn" ? "Burn Complete" : "Accounts Closed");

/* ---- closing the accounts a sale emptied (end of the sell run) ------------ */
export const closeAfterSellTitle = (n: number) => `Close ${n} empty ${plural(n, "account", "accounts")}`;
export const closeAfterSellIntro = (n: number) =>
  `The ${plural(n, "token you sold leaves an empty account", "tokens you sold leave empty accounts")} in your wallet. Closing ${plural(n, "it", "them")} returns the SOL ${plural(n, "it holds", "they hold")}: one more approval.`;
export const CLOSE_ACTION_LABEL = "Close Accounts";

/* ---- failures ------------------------------------------------------------ */
export function cleanupFailureCopy(kind: TokenCleanupKind, failure: TokenCleanupFailureKey): { title: string; desc: string; note?: string } {
  // The same titles and sentences as Swap's and staking's, said of a burn (or of closing the emptied accounts).
  const burn = kind === "burn";
  const unmoved = burn ? "your tokens haven\u2019t moved" : "your accounts haven\u2019t changed";
  const Unmoved = burn ? "Your tokens haven\u2019t moved" : "Your accounts haven\u2019t changed";
  switch (failure) {
    case "disabled": return { title: burn ? "Burning Isn\u2019t Available Yet" : "Closing Isn\u2019t Available Yet", desc: `In-app ${burn ? "burning" : "closing"} isn\u2019t switched on yet. No transaction was submitted, and ${unmoved}.` };
    case "protected_token": return { title: "Can\u2019t Burn This Token", desc: `This token is on WealthSmith\u2019s approved list, so it\u2019s never burned. No transaction was submitted, and ${unmoved}.` };
    case "not_fungible": return { title: "Can\u2019t Burn This Item", desc: `This looks like an NFT or another whole-unit item, which may be worth something no market shows. No transaction was submitted, and ${unmoved}.` };
    case "frozen": return { title: "Token Is Frozen", desc: `Its issuer has frozen this token in your wallet, so it can\u2019t be ${burn ? "burned" : "closed"}. No transaction was submitted, and ${unmoved}.` };
    case "not_empty": return { title: "Account Isn\u2019t Empty", desc: `This account still holds tokens, so it can\u2019t be closed. No transaction was submitted, and ${unmoved}.` };
    case "not_found": return { title: "Couldn\u2019t Find This Token", desc: `We couldn\u2019t find this token in your wallet. It may have changed since this page loaded. ${Unmoved}.` };
    case "verification_failed": return { title: burn ? "We Couldn\u2019t Verify This Burn" : "We Couldn\u2019t Verify This Close", desc: `The transaction details didn\u2019t match the ${burn ? "tokens you chose" : "accounts to close"}, so we stopped before requesting your approval. No transaction was submitted.` };
    case "expired": return { title: burn ? "Your Burn Details Expired" : "Your Close Details Expired", desc: "No transaction was submitted. Refresh to review the latest details and fee." };
    case "declined": return { title: burn ? "Burn Canceled" : "Close Canceled", desc: `${Unmoved}. The request was declined in your wallet, so no transaction was submitted.` };
    case "submit_failed": return { title: burn ? "Your Burn Wasn\u2019t Sent" : "Your Close Wasn\u2019t Sent", desc: `No transaction was submitted. ${Unmoved}. Please try again.` };
    case "reverted": return {
      title: burn ? "Your Burn Failed" : "Your Close Failed",
      desc: `${burn ? "Your tokens weren\u2019t burned" : "Your accounts weren\u2019t closed"}. A network fee was charged.`,
      note: "You can try again. Another attempt may incur a network fee.",
    };
    case "confirm_timeout": return { title: "Awaiting Confirmation", desc: `Confirmation is taking longer than expected. Your ${burn ? "burn" : "close"} may still complete. Check its status before trying again.` };
    case "not_landed": return { title: burn ? "Your Burn Expired" : "Your Close Expired", desc: `${Unmoved}. The transaction wasn\u2019t approved in time, so it expired before it reached the network. Try again, and approve it in your wallet right away.` };
    case "unavailable":
    default: return { title: burn ? "Couldn\u2019t Prepare Your Burn" : "Couldn\u2019t Prepare Your Close", desc: `We couldn\u2019t prepare the ${burn ? "burn" : "close"} right now. No transaction was submitted, and ${unmoved}.` };
  }
}
