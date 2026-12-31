/**
 * verifiedTokenIdentity — what the engine does with a wallet token OUTSIDE our approved registry.
 *
 * THE PROBLEM IT SOLVES. The registry is twelve tokens. A token it cannot name used to have no
 * identity and no trusted value, and ONE such token left the whole portfolio's net worth
 * unresolved: no total, no On Track, no Rebalance, no Trim. In a sample of 40 real DeFi wallets
 * (2026-11-27) 34 held at least one — so most real users saw none of it.
 *
 * THE RULE (product owner, 2026-11-26 and 2026-11-27). Jupiter's verified token list decides,
 * by exact mint, in three steps:
 *
 *   1. COUNTED — Jupiter has verified the mint AND we have a sourced price for it. Its value is
 *      part of the portfolio like any other priced token's.
 *        · tagged `stable` by Jupiter  → the STABLES side of the crypto/stables split, so
 *          Rebalance does not mistake PYUSD for crypto. It is NOT part of the Safety Buffer,
 *          which stays limited to our own approved stablecoins.
 *        · everything else             → the crypto side.
 *   2. TRIM CANDIDATE — counted, AND tagged `meme` by Jupiter (or named in
 *      `VERIFIED_IDENTITY_EXTRA_MINTS`: PUMP). "All meme tokens + PUMP should be trimmed; we
 *      wouldn't suggest trimming stablecoins, JUP or LP tokens."
 *   3. LEFT OUT — everything else the registry cannot name: not verified by Jupiter, or verified
 *      but without a sourced price. It is NOT counted and it does NOT block. It stays visible
 *      in the wallet's list with no value, and the user is told how many tokens were left out.
 *      SINCE 2026-12-30 the same holds for a staked-SOL token from Sanctum's list with no sourced
 *      price (isUnpricedListLst): out of the totals, never blocking, shown with no value — and only when
 *      every price source answered that read and none had a price (`noPriceConfirmed`); a failed price call
 *      leaves the token counted, as before that day.
 *
 * WHY AN UNVERIFIED TOKEN IS LEFT OUT EVEN WHEN A PRICE IS QUOTED FOR IT. Anyone can create a
 * token, seed a tiny pool and airdrop it: the quoted price is real arithmetic on a market
 * nobody can sell into. In the same sample one wallet's unverified tokens were "worth" seven
 * times everything else it held. Counting that would overstate the portfolio; letting it block
 * would let a stranger's airdrop switch off someone's suggestions.
 *
 * WHAT DOES NOT CHANGE: the position's own `symbol` and `name` (the shortened address and
 * "Unknown token"). LP detection, receipt dedupe and the registry stablecoin test still read
 * those, which is why a verified stablecoin is never taken for a Safety Buffer asset.
 *
 * WHO MAY READ A LISTING. Only this module looks inside `position.listing`; the engine asks it
 * questions. Its readers are named and checked by fixture TL-15.
 *
 * ONE KNOWN LIMIT. If the listing lookup fails (Jupiter unreachable and nothing cached), no
 * token carries a listing for that read, so verified tokens are left out too until the next
 * read. The portfolio is then understated — never overstated — and the "left out" note says so.
 */
import { lookupMint, positionDisplaySymbol, positionHoldsBalance, type WalletPosition } from "./walletPosition";

/** Off switch. False restores "only registry tokens count" with no other change. */
export const VERIFIED_LISTING_IS_IDENTITY = true;

/**
 * Verified tokens treated like a meme coin although Jupiter does not tag them one. Exact mints,
 * each with the decision that put it here. Keep this short: the tag is the rule, this is the
 * exception.
 */
export const VERIFIED_IDENTITY_EXTRA_MINTS: ReadonlySet<string> = new Set([
  // PUMP (pump.fun) — tagged `defi` by Jupiter; to be trimmed with the meme coins (2026-11-27).
  "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn",
]);

export interface VerifiedMemeIdentity {
  symbol: string;
  name: string;
  iconUrl: string | null;
}

/** A plain direct-wallet token the registry could not name. */
export function isUnnamedWalletToken(p: WalletPosition): boolean {
  return p.source === "wallet" && p.type === "token" && p.name === "Unknown token";
}

/** The Jupiter-verified listing of an unnamed wallet token, or null. Shape-checked; nothing is trusted loosely. */
function verifiedListingOf(p: WalletPosition): NonNullable<WalletPosition["listing"]> | null {
  if (!VERIFIED_LISTING_IS_IDENTITY) return null;
  if (!isUnnamedWalletToken(p) || typeof p.mint !== "string" || p.mint.length === 0) return null;
  const l = p.listing;
  if (l == null || l.source !== "jupiter_verified") return null;
  if (typeof l.symbol !== "string" || l.symbol.length === 0 || typeof l.name !== "string" || l.name.length === 0) return null;
  return l;
}

const hasSourcedValue = (p: WalletPosition): boolean => typeof p.valueUsd === "number" && Number.isFinite(p.valueUsd) && p.valueUsd >= 0;

/**
 * STEP 1 — counted: Jupiter-verified, with a sourced price. The token is an ordinary priced
 * token to the portfolio from here on.
 */
export function isCountedVerifiedToken(p: WalletPosition): boolean {
  return verifiedListingOf(p) != null && hasSourcedValue(p);
}

/** Counted, and tagged a stablecoin by Jupiter: the stables side of the allocation. Never the Safety Buffer. */
export function isVerifiedStableToken(p: WalletPosition): boolean {
  return isCountedVerifiedToken(p) && verifiedListingOf(p)?.stable === true;
}

/**
 * STEP 2 — the identity Trim may use for a token the registry could not name, or null.
 * Non-null only when the listing is Jupiter-verified and either carries Jupiter's `meme` tag
 * (strictly `true`) or is one of the mints named in `VERIFIED_IDENTITY_EXTRA_MINTS`.
 * A stablecoin is never a Trim candidate, whatever else it is tagged.
 */
export function verifiedMemeIdentity(p: WalletPosition): VerifiedMemeIdentity | null {
  const l = verifiedListingOf(p);
  if (l == null) return null;
  if (l.stable === true) return null;
  if (l.meme !== true && !VERIFIED_IDENTITY_EXTRA_MINTS.has(p.mint as string)) return null;
  return { symbol: l.symbol, name: l.name, iconUrl: typeof l.iconUrl === "string" ? l.iconUrl : null };
}

/** STEP 3 — left out: an unnamed wallet token that is not counted. */
export function isLeftOutToken(p: WalletPosition): boolean {
  return isUnnamedWalletToken(p) && !isCountedVerifiedToken(p);
}

/**
 * A STAKED-SOL TOKEN FROM SANCTUM'S LIST WITH NO SOURCED PRICE (owner, 2026-12-30: "As you recommend" —
 * UNPRICED_ASSET_RECORD below). Sanctum's list names it, so it is a liquid staking row at once; but it is not one of the
 * app's own (JitoSOL, JupSOL, mSOL, bSOL, …: those are in the registry and keep the grey Rebalance card), and its only price
 * sources are DefiLlama and Jupiter, which may never have one. Held with an amount and no value, it is LEFT OUT OF THE
 * TOTALS like every other token without a sourced price — and it is back in them on the read that prices it.
 * Only the totals: it stays a staking row, with its own actions, and is never a clean-up (Sell / Burn) candidate.
 *
 * NARROWED THE SAME DAY, AFTER REVIEW (UNPRICED_ASSET_RECORD.narrowedAfterReview — the builder's proposal, not yet seen by
 * the owner). "No value" alone does not say the token has no price: one failed price call leaves a normally priced holding
 * with no value for that read, and leaving THAT out would size an active Rebalance on a portfolio missing it. So the row
 * is left out only when it carries `noPriceConfirmed: true` — on its read every price source answered and none had a price
 * (tokenPrices.ts, `confirmedNoPrice`; set by applyPrice). A source failed or timed out, or the row does not say (one stored
 * before the field existed): it stays COUNTED, and the Rebalance card is grey and names it, exactly as before 2026-12-30.
 */
export function isUnpricedListLst(p: WalletPosition): boolean {
  if (!VERIFIED_LISTING_IS_IDENTITY) return false;
  if (p.source !== "sanctum" || p.type !== "lst" || typeof p.mint !== "string" || p.mint.length === 0 || lookupMint(p.mint) != null) return false;
  if (p.noPriceConfirmed !== true) return false;
  return typeof p.amount === "string" && /^[0-9]+$/.test(p.amount) && !/^0+$/.test(p.amount) && !(typeof p.valueUsd === "number" && Number.isFinite(p.valueUsd));
}

export interface CountedPositions {
  /** What the portfolio is made of: every total, every assessment and every suggestion reads only these. */
  counted: WalletPosition[];
  /**
   * Tokens left out, prepared for DISPLAY: the same rows with their quoted price and value
   * removed, so a list can show them (amount, address) without a number the totals do not
   * include. Never feed these to a total or to the engine.
   */
  leftOut: WalletPosition[];
  /**
   * Staked-SOL tokens from Sanctum's list that no price source has a price for (isUnpricedListLst), for DISPLAY in the staking table,
   * with no value. In no total, and never among `leftOut`: they are not tokens "we couldn't verify", and nothing that
   * cleans those up (Sell, Burn) may ever meet them.
   */
  unpriced: WalletPosition[];
}

/**
 * Split a wallet read into what counts and what is left out. This is the ONE place a left-out
 * token is separated; call it where positions enter the app (the wallet hook, the server's
 * snapshot reader) so nothing downstream has to remember to.
 */
export function splitCountedPositions(positions: readonly WalletPosition[]): CountedPositions {
  const counted: WalletPosition[] = [];
  const leftOut: WalletPosition[] = [];
  const unpriced: WalletPosition[] = [];
  for (const p of positions) {
    if (isLeftOutToken(p)) leftOut.push({ ...p, valueUsd: null, priceUsd: null, change24hPct: undefined });
    else if (isUnpricedListLst(p)) unpriced.push({ ...p, valueUsd: null, priceUsd: null });
    else counted.push(p);
  }
  return { counted, leftOut, unpriced };
}

/**
 * WHICH COUNTED ASSET HAS NO PRICE, for the greyed Rebalance button's words (owner, 2026-12-30). `positions`: the ones the
 * Rebalance was measured from. `named` is the FIRST asset with no price in the wallet read's own order (the order the
 * Portfolio tables list unpriced rows in), by the name its row shows; `others` the number of others, each symbol once.
 * A position inside a protocol (lending, a pool, a loan) whose value could not be read is never named — its token has a
 * price, the position has no value — but counts among the others; nor is a token nobody could name. Debt, empty rows and
 * priced rows are not counted at all. Nothing to name → `named` null.
 * "Empty" is the completeness assessment's own test (positionHoldsBalance): a Hubble loan whose value could not be read
 * holds its collateral, so it counts among the others.
 */
export function unpricedAssetsNamed(positions: readonly WalletPosition[]): { named: string | null; others: number } {
  const seen: string[] = [];
  let named: string | null = null;
  for (const p of positions) {
    if (p.side === "borrowed" || (typeof p.valueUsd === "number" && Number.isFinite(p.valueUsd))) continue;
    if (!positionHoldsBalance(p)) continue;
    const symbol = p.type !== "protocol" && p.name !== "Unknown token" ? positionDisplaySymbol(p) : null;
    const key = symbol ? `asset:${symbol}` : `position:${p.id}`;
    if (!seen.includes(key)) seen.push(key);
    if (symbol && named == null) named = symbol;
  }
  return { named, others: named == null ? 0 : seen.length - 1 };
}

/**
 * 2026-12-30. AN ASSET WITH NO PRICE NO LONGER HOLDS THE REBALANCE CARD GREY FOR AS LONG AS IT IS HELD. It amends the rule
 * of 2026-12-29 (state/approvedCopy.ts, REBALANCE_UNPRICED_REASON: a counted asset with no price → the Rebalance card shows
 * greyed, the reason on its button). The owner was shown that a staked-SOL token from Sanctum's list may never get a price, with
 * the options and the wording, and answered with the words quoted; `recommendationAsPutToOwner` is what was agreed to.
 *
 * AMENDED 2026-12-31 (`wordingAmended20261231`): the ENDING of the two sentences that name the asset. `approvedWording` is kept
 * as approved on 2026-12-30; the sentences the app shows since 2026-12-31 are the amendment's. The rule itself did not change.
 */
export const UNPRICED_ASSET_RECORD = {
  id: "unpriced_asset_v1",
  decidedAt: "2026-12-30",
  decidedByRole: "ws_product_owner",
  amends: "the unpriced-Rebalance rule of 2026-12-29 (state/approvedCopy.ts, REBALANCE_UNPRICED_REASON)",
  ownerWords: "As you recommend",
  recommendationAsPutToOwner: "Treat such a token like any other token without a price: leave it out of the totals, so it never blocks… plus name the asset on the greyed button",
  built: [
    "A staked-SOL token from Sanctum's list (not one of the app's own) held with no sourced price is left out of the totals (isUnpricedListLst, splitCountedPositions): it never holds back Rebalance, On Track, Trim or the position review. It stays in the Staked Assets table with no value and with its own actions, the card says how many such tokens are not in the totals, and it is counted again on the read that prices it.",
    "What still greys the card (one of the app's own tokens, or any other counted asset, with no price on this read): the button names the asset (unpricedAssetsNamed; suggestions/rebalanceSuggestion.ts, rebalanceUnpricedReason).",
  ],
  approvedWording: {
    caption: ["1 token without a price isn\u2019t included in your totals.", "{n} tokens without a price aren\u2019t included in your totals."],
    oneAsset: "{SYMBOL} has no price right now, so we can\u2019t size this swap.",
    severalAssets: "{SYMBOL} and {n} more have no price right now, so we can\u2019t size this swap.",
  },
  /**
   * 2026-12-31. THE OWNER'S OWN WORDS replace the ending of `approvedWording.oneAsset` / `severalAssets` (the caption is untouched).
   * Those two stay above as they were approved on 2026-12-30 and are in no screen any more.
   */
  wordingAmended20261231: {
    date: "2026-12-31",
    decidedByRole: "ws_product_owner",
    amends: ["approvedWording.oneAsset", "approvedWording.severalAssets"],
    seenOn: "The greyed PAXG sale card, whose action line reads \u201cSwap PAXG to USDC\u201d while its button's hover said \u201cJUP has no price right now, so we can\u2019t size this swap.\u201d",
    ownerWordsOnSeeingIt: "but we are telling to swap paxg to usdc",
    ownerWords: "this JUP has no price right now, so we can\u2019t measure your portfolio to size this swap.",
    oneAsset: "{SYMBOL} has no price right now, so we can\u2019t measure your portfolio to size this swap.",
    severalAssets: "{SYMBOL} and {n} more have no price right now, so we can\u2019t measure your portfolio to size this swap.",
    /** Not the owner's words: the sentence of 2026-12-29 for when no asset can be named (state/approvedCopy.ts, REBALANCE_UNPRICED_REASON). */
    noneNamed: {
      sentence: "Some of your assets have no price right now, so we can\u2019t measure your portfolio to size this swap.",
      status: "same ending applied by the builder, told to the owner 2026-12-31, not objected to",
    },
    unchanged: ["Which reads grey the card, which asset is named and how the others are counted.", "approvedWording.caption."],
  },
  unchanged: ["The app's own staked-SOL tokens and every registry token with no price on a read: the grey card.", "Tokens we could not verify: left out with their own sentence, and the Sell / Burn clean-up.", "No Convert to SOL card for a token with no price: it cannot be sized."],
  /** What the owner was not asked. Chosen by the builder. */
  proposedNeedsOwnerApproval: [
    "Where the sentence shows: under the Staked Assets title, where the rows are. A wallet with both kinds reads each sentence in its own card (Liquid Assets: tokens we couldn\u2019t verify; Staked Assets: tokens without a price).",
    "Which asset the button names: the first one with no price in the wallet read's own order (the order the Portfolio tables list unpriced rows in). {n} is the number of OTHER assets with no price, each symbol once.",
    "A position inside a protocol (lending, a liquidity pool, a loan) whose value could not be read is not named: it is the position, not its token, that has no value. It counts in {n}; when nothing can be named the old sentence stays.",
    "A list token is left out only on a read where every price source answered and none had a price for it; when a price call failed it stays counted and the Rebalance card is grey and names it (narrowedAfterReview).",
  ],
  /**
   * 2026-12-30, later the same day. NOT A DECISION OF THE OWNER: proposed by the builder after review, needs owner
   * confirmation. The owner has not seen it. It makes the approved rule apply to fewer reads, with no new words on screen.
   */
  narrowedAfterReview: {
    date: "2026-12-30",
    status: "proposed by the builder after review, needs owner confirmation",
    ownerHasSeenIt: false,
    finding: "Two reviewers, independently: the price read drops a mint whenever DefiLlama has no confident price and the Jupiter call fails or omits it. As first built, ONE failed price call on one read left a normally priced holding of a list token out of the totals and produced an active Rebalance sized without it — in the wrong direction. Before 2026-12-30 that read gave the grey card.",
    narrowing: "The token is left out ONLY when, on that read, every price source asked for its mint answered and none had a price for it. A source failed, timed out or sent an entry we refused, or the row does not say whether the sources answered (a row stored before this): the token stays counted exactly as before 2026-12-30 — the grey Rebalance card with the approved sentence that names it.",
    how: "The price read reports the mints both feeds answered for with no entry (wallet/tokenPrices.ts, confirmedNoPrice); applyPrice marks the row (WalletPosition.noPriceConfirmed: true); isUnpricedListLst requires the mark. The mark travels with the row, so a stored row is split the same way when it is read back.",
    /** Later the same day, after the pre-release audit. Still the builder's proposal; the owner has not seen it. */
    answeredMeans: "A source has ANSWERED a read only when its reply carries a usable price for at least one of the mints asked on that read. An HTTP 200 reply that is empty, error-shaped, or carries none of the mints asked is not an answer, and an entry for the token itself that is there but null or unusable is not \u201cno price\u201d: in each case the token stays counted, with the grey Rebalance card that names it (unpricedAsset.fixtures, UA-10).",
    stillLeftOpenHere: "A source that prices the other mints asked and simply omits the token DOES still confirm \u201cno price\u201d on that read: from the browser it cannot be told apart from a token no source prices. That case is closed on the server in a later step, by a rule that a token is left out only if it was never seen priced in this wallet; it is not built in this file.",
    /** Later again, the same day: the server step named above, built. Still the builder's proposal; the owner has not seen it. */
    neverSeenPricedOnTheServer: {
      status: "proposed by the builder after review, needs owner confirmation",
      ownerHasSeenIt: false,
      rule: "On the server, where a wallet's read is stored: a list token is left out of the totals ONLY if this wallet's stored read has never shown it with a price. When a read is stored and the read stored before it shows the same token with a price, the token stays counted although the sources say they have none: no value, the grey Rebalance card with the approved sentence that names it, exactly as before 2026-12-30, on every read until it is priced again. A token the stored read has never shown priced (a wallet's first read, a token just acquired) is left out when the sources confirm it has no price, as approved.",
      how: "The stored row carries `pricedBefore: true` in place of `noPriceConfirmed` (backend: services/wallet/storedPositionRules.ts, carryPricedBefore; used where portfolioSnapshot.ts stores a read). The flag exists only in a stored read: the wallet read never sets it and nothing in this engine reads it; a row without `noPriceConfirmed` is counted, so the browser's own split keeps what the server kept. No database change.",
      limits: "The memory is the stored read itself. A token sold completely and bought again, or missing from a stored read that could not read the wallet's tokens, is a new one to it. A browser that reads the chain itself (this design system's own wallet read) has no stored read and keeps the case named in stillLeftOpenHere.",
      wordingUsed: "None new.",
    },
    wordingUsed: "None new. approvedWording.oneAsset / severalAssets, as approved.",
    alsoFixed: "The number of other assets with no price ({n}) now counts a Hubble loan whose value could not be read, by the completeness assessment's own balance test (walletPosition.ts, positionHoldsBalance).",
  },
} as const;
