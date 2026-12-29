/**
 * deployTable — shared formatting/link helpers for the Asset Deployment Overview
 * table cards (Liquid Assets / Staked Assets / Yield Strategies). No values are
 * computed here beyond display formatting of SOURCED numbers.
 */
import { positionDisplaySymbol, type WalletPosition } from "../wallet/walletPosition";

/**
 * Solscan's native-SOL token page id (all 1s). Distinct from the wrapped-SOL
 * mint (…112): native SOL and native stake are NOT wSOL holdings, so their
 * explorer link goes to the native SOL page.
 */
const NATIVE_SOL_ID = "So11111111111111111111111111111111111111111";

/** Whole-dollar USD, e.g. "$22,800". */
export const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * A held value: whole dollars, and "<$1" for one that is less (Ashot, 2026-12-28, D10: "i like the second option more"). It read
 * "$0" beside a token that is held. 99.5 cents and up is a dollar to the cent ("1 USDC" at 0.9998), so it stays "$1".
 */
export const usdValue = (n: number) => (n > 0 && n < 0.995 ? "<$1" : usd0(n));

/** On-chain amount + symbol, rounded for display, e.g. "0.11 SOL", "15,224.51 USDC"; less than 0.01 reads "<0.01 PAXG", never "0". */
/**
 * A row whose amount is already a phrase naming its tokens ("4.2 SOL + 610 USDC" — an LP position; a Hubble loan):
 * shown as it is. Adding the row's symbol after it doubled the pair ("4.2 SOL + 610 USDC SOL/USDC"), 2026-12-11.
 */
const isAmountPhrase = (p: WalletPosition): boolean => p.uiAmount == null && typeof p.amount === "string" && !/^[0-9.,]+$/.test(p.amount.trim());

export function formatAmount(p: WalletPosition): string {
  if (isAmountPhrase(p)) return p.amount;
  const amount =
    p.uiAmount != null
      ? p.uiAmount > 0 && p.uiAmount < 0.01 ? "<0.01" : p.uiAmount.toLocaleString("en-US", { maximumFractionDigits: 2 })
      : p.amount;
  return `${amount} ${positionDisplaySymbol(p)}`;
}

/**
 * Whole-token amount + symbol, e.g. "30 SOL", "15,255 USDC" — the fractional part
 * is dropped (truncated, so the figure never rounds up past the real balance); less than one reads "<1 SOL", never "0 SOL".
 * Used for the simplified mobile earning tables; the precise amount stays on
 * desktop and via the asset's explorer link.
 */
export function formatAmountWhole(p: WalletPosition): string {
  if (isAmountPhrase(p)) return p.amount;
  const amount =
    p.uiAmount != null ? (p.uiAmount > 0 && p.uiAmount < 1 ? "<1" : Math.trunc(p.uiAmount).toLocaleString("en-US")) : p.amount;
  return `${amount} ${positionDisplaySymbol(p)}`;
}

/**
 * Block-explorer page for the row. A position that carries its own explorer wins
 * (a manually added BTC/ETH holding lives on its own chain, not Solana);
 * otherwise Solscan by mint (native SOL / native stake → the native SOL page).
 *
 * LP rows (the product owner, 2026-12-16: "link all LP rows to the position page") link to the POSITION's own
 * Solscan account page — Orca Whirlpool, Meteora DLMM and DAMM v2 — never to the position NFT's token page (Orca,
 * DAMM v2) or to nothing (DLMM has no token). A DAMM v1 position IS its LP token (`lpPosition.position` is the LP
 * mint), so it keeps the token page.
 */
export function explorerUrl(p: WalletPosition): string | undefined {
  if (p.explorerUrl) return p.explorerUrl;
  // A Hubble loan row (the product owner, 2026-12-16: "can we add USDH link as well?") links the same way, to its loan
  // account (UserMetadata) — the row has no token of its own.
  const positionAccount = p.orcaPosition?.position
    ?? (p.lpPosition && p.lpPosition.poolType !== "damm_v1" ? p.lpPosition.position : undefined)
    ?? p.hubbleLoan?.metadata;
  if (positionAccount) return `https://solscan.io/account/${positionAccount}`;
  const mint = p.type === "native" || p.type === "stake" ? NATIVE_SOL_ID : p.mint;
  return mint ? `https://solscan.io/token/${mint}` : undefined;
}

/**
 * Official protocol app pages for the review-only Manage handoff (patterns/
 * portfolio-overview.md — Manage Link Behavior). Static, approved destinations
 * only; a protocol not listed here gets NO Manage link (never invented).
 */
export const PROTOCOL_MANAGE_URLS: Record<string, string> = {
  Marinade: "https://app.marinade.finance",
  Jito: "https://www.jito.network/staking/",
  BlazeStake: "https://stake.solblaze.org",
  Jupiter: "https://jup.ag",
  Sanctum: "https://app.sanctum.so",
  Kamino: "https://app.kamino.finance",
  // Meteora's own app (Ashot, 2026-12-11): a Meteora row with no in-app action (one without its own position, e.g. a
  // table that offers no Withdraw) still offers Manage. DLMM, DAMM v2 and DAMM v1 rows offer Withdraw instead.
  Meteora: "https://app.meteora.ag",
};

/**
 * Review-only Manage destination for a position: an explicit sourced URL on the
 * position wins (e.g. native stake → its validator's explorer page); otherwise
 * the approved protocol app page; otherwise none (button hidden, not invented).
 */
export function manageUrlFor(p: WalletPosition): string | undefined {
  if (p.manageUrl) return p.manageUrl;
  // A Sanctum-list row is Sanctum's only when it is labelled so: stSOL (Lido) and tokens on the standard stake-pool
  // program (BNSOL, PSOL, …) are not Sanctum's, and app.sanctum.so is not where they are managed (2026-12-14).
  const key = Object.keys(PROTOCOL_MANAGE_URLS).find(
    (name) => p.protocol === name || (p.source === name.toLowerCase() && (p.source !== "sanctum" || p.protocol === "Sanctum"))
  );
  return key ? PROTOCOL_MANAGE_URLS[key] : undefined;
}
