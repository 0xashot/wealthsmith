/**
 * hubble — READ-ONLY detection of Hubble Protocol USDH borrowing positions (CDPs).
 *
 * Hubble lets a user deposit collateral (SOL, mSOL, ETH, …) and mint USDH, a crypto-collateralized stablecoin. A
 * loan lives in a UserMetadata account owned by the Hubble borrowing program; the raw on-chain debt field
 * UNDERSTATES the true debt because liquidation losses and the stability fee are redistributed pro-rata across
 * borrowers via the borrowing-market state. So the amounts come from Hubble's official SDK math
 * (`calculateTotalDebt` / `calculateTotalCollateral`), which reads that state.
 *
 * WHAT A HOLDER SEES (decided 2026-12-14, hubbleDecision.ts — reading fixes only, no in-app actions):
 *   1. A loan whose debt is repaid but whose collateral is still deposited is KEPT (it was dropped: real money went
 *      missing from the portfolio). It is a plain collateral row, not a debt.
 *   2. More collateral is valued: SOL, mSOL, ETH (Wormhole), RAY, stSOL and daoSOL have a usable sourced price. A
 *      collateral token with no usable price (Sollet BTC, FTT, SRM, LDO, kTokens, …) — and any collateral the SDK
 *      does not know — keeps the row's value at "—" rather than understating it.
 *   3. The loan's BORROW RATE is shown as a cost. USDH borrowing is NOT interest-free: each market charges a
 *      "stability fee" in annual basis points, added to every borrower's debt by an hourly keeper (measured on
 *      chain 2026-12-14: the main market's 1500 = 15.0% a year). It is read live from the loan's own market, never
 *      written in. It is a COST, so it is carried in `borrowRatePct`, never in `apy` (the engine reads `apy` as yield).
 *   4. The row links to Hubble's own app, where Repay and Withdraw still work.
 *   AMENDED 2026-12-15 (hubbleDecision: "start building repay, withdraw and exit card"): each row also carries the
 *   loan's execution identity, `hubbleLoan` — the loan account, its market, the debt and every collateral token in
 *   BASE UNITS (exact, from the same account fields the program uses; hubbleLoanRawTotals). Manage stays.
 *
 * Lazy-imported so the SDK stays off the main bundle. READ-ONLY: account reads only; no signing.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import { ExtraCollateralMap, Hubble, calculateTotalCollateral, calculateTotalDebt } from "@hubbleprotocol/hubble-sdk";
import { lookupMint, type HubbleLoanIdentity, type PositionLeg, type WalletPosition } from "./walletPosition";

// One fixed format, wherever the read runs (a server or a browser in any locale).
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
/** An amount too small to show at 4 decimals reads "<0.0001", never "0". */
const fmtAmount = (n: number) => (fmt(n) === "0" ? "<0.0001" : fmt(n));
const num = (v: unknown): number => Number((v as { toString(): string })?.toString?.() ?? v ?? 0);

/** Hubble's own app: Repay and Withdraw collateral are still offered there (checked 2026-12-14). */
export const HUBBLE_MANAGE_URL = "https://app.hubbleprotocol.io/borrow";

const USDH_MINT = "USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX";
/** Sentinel mint that never resolves a price → forces the row's value to "—". */
const UNPRICEABLE = "UNPRICEABLE";

/**
 * Collateral mints with a usable sourced price (checked 2026-12-14). Anything else is UNPRICEABLE on purpose: Sollet
 * BTC is quoted at a garbage price on a few hundred dollars of liquidity, Sollet FTT and SRM likewise, LDO and the
 * kUSDH-USDC kToken have no price at all. Never widen this from a price API's say-so alone.
 */
const PRICEABLE_MINTS: ReadonlySet<string> = new Set([
  "So11111111111111111111111111111111111111112", // SOL
  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", // mSOL
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", // ETH (Wormhole) — what Hubble's ETH vault actually holds
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", // RAY
  "7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj", // stSOL
  "GEJpt3Wjmr628FqXxTgxMce1pLntcPV4uFi8ksxMyPQh", // daoSOL
]);

/**
 * DUST THAT DOES NOT BLOCK A VALUE (Ashot, 2026-12-14: "ignore the dust"). Old liquidations spread tiny amounts of
 * FTT, SRM and Sollet BTC into many loans; with no trustworthy price, a few thousandths of FTT left a fully valued
 * loan at "—" (six real loans, 3,699 USDH of debt). Below these amounts — a few cents at most at any price these
 * tokens ever had — the token stays in the row's text but is left out of its value. Above them it stays unpriceable.
 */
export const HUBBLE_IGNORABLE_DUST: Readonly<Record<string, number>> = {
  AGFEad2et2ZJif9jaGpdMixQqvW5i81aBdvKe7PHNfz3: 0.05, // FTT
  SRMuApVNdxXokk5GT7XD5cUUgXMBCoAz2LHeuAoKWRt: 0.05, // SRM
  "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E": 0.00001, // Sollet BTC
};

/** The seven named collateral fields on a Hubble loan → display symbol and the mint the vault holds. */
const BASE_COLLATERAL: ReadonlyArray<{ key: HubbleBaseCollateralKey; symbol: string; mint: string }> = [
  { key: "sol", symbol: "SOL", mint: "So11111111111111111111111111111111111111112" },
  { key: "msol", symbol: "mSOL", mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So" },
  { key: "eth", symbol: "ETH", mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs" },
  { key: "btc", symbol: "BTC", mint: "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E" },
  { key: "ray", symbol: "RAY", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" },
  { key: "srm", symbol: "SRM", mint: "SRMuApVNdxXokk5GT7XD5cUUgXMBCoAz2LHeuAoKWRt" },
  { key: "ftt", symbol: "FTT", mint: "AGFEad2et2ZJif9jaGpdMixQqvW5i81aBdvKe7PHNfz3" },
];
export type HubbleBaseCollateralKey = "sol" | "msol" | "eth" | "btc" | "ray" | "srm" | "ftt";

/** How the SDK's extra-collateral names are shown. */
const EXTRA_SYMBOL: Record<string, string> = { MSOL: "mSOL", STSOL: "stSOL", KUSDHUSDCORCA: "kUSDH-USDC", JSOL: "JSOL" };

/** One Hubble loan, already converted to whole tokens. */
export interface HubbleLoanFacts {
  /** A stable id for the row (the loan account's address). */
  id: string;
  /** USDH owed, redistribution-adjusted. */
  debtUsdh: number;
  /** Whole-token amounts of the seven named collateral types. */
  base: Partial<Record<HubbleBaseCollateralKey, number>>;
  /** Extra collateral the SDK knows, by its Hubble token id, in whole tokens. */
  extras: Array<{ tokenId: number; amount: number }>;
  /** How many collateral tokens the loan holds that the SDK does NOT know (so their amount cannot be read). */
  unknownCollateralCount: number;
  /** The loan's market's stability fee, in annual basis points; null when it could not be read. */
  stabilityFeeBps: number | null;
  /** The loan's execution identity (2026-12-15) — carried onto the row as `hubbleLoan`. Absent in display-only uses. */
  loan?: HubbleLoanIdentity;
}

/**
 * One loan's account fields, in BASE UNITS, as the program stores them (UserMetadata + its market's reward-per-token
 * figures). The seven named collateral fields are in Hubble's collateral-index order: SOL 0, ETH 1, BTC 2, SRM 3,
 * RAY 4, FTT 5, mSOL 6; extra collateral carries its own index (tokenId).
 */
export interface HubbleRawLoan {
  status: number;
  borrowedStablecoin: bigint;
  userStake: bigint;
  userStablecoinRewardPerToken: bigint;
  marketStablecoinRewardPerToken: bigint;
  deposited: bigint[];
  inactive: bigint[];
  extras: Array<{ tokenId: number; amount: bigint }>;
  userCollateralRewardPerToken: bigint[];
  marketCollateralRewardPerToken: bigint[];
}

/** The reward-per-token scale (the SDK's DECIMAL_FACTOR). */
const REWARD_SCALE = 1_000_000_000_000_000n;

/**
 * PURE. A loan's debt and collateral in BASE UNITS — the SDK's calculateTotalDebt / calculateTotalCollateral, without
 * its unit conversions: debt = borrowed + pending (a loan's share of redistributed debt and the stability fee, rounded
 * UP — a repay never falls short by a unit); collateral = deposited + inactive + pending redistributed collateral
 * (rounded DOWN — a withdrawal never asks for a unit the loan does not hold). Pending amounts apply to an active loan
 * (status 1) only, as the SDK's. Collateral with nothing in it is left out; the list is in index order.
 */
export function hubbleLoanRawTotals(l: HubbleRawLoan): { debtRaw: bigint; collateral: Array<{ index: number; raw: bigint }> } {
  const active = l.status === 1;
  const diff = l.marketStablecoinRewardPerToken - l.userStablecoinRewardPerToken;
  const pendingDebt = active && diff > 0n ? (diff * l.userStake + REWARD_SCALE - 1n) / REWARD_SCALE : 0n;
  const byIndex = new Map<number, bigint>();
  const put = (index: number, raw: bigint) => { if (raw > 0n) byIndex.set(index, (byIndex.get(index) ?? 0n) + raw); };
  for (let i = 0; i < 7; i++) {
    const cdiff = (l.marketCollateralRewardPerToken[i] ?? 0n) - (l.userCollateralRewardPerToken[i] ?? 0n);
    const pending = active && cdiff > 0n ? (cdiff * l.userStake) / REWARD_SCALE : 0n;
    put(i, (l.deposited[i] ?? 0n) + (l.inactive[i] ?? 0n) + pending);
  }
  for (const e of l.extras) put(e.tokenId, e.amount);
  return {
    debtRaw: l.borrowedStablecoin + pendingDebt,
    collateral: [...byIndex].sort((a, b) => a[0] - b[0]).map(([index, raw]) => ({ index, raw })),
  };
}

/**
 * PURE. One loan → its portfolio row, or null when the loan holds nothing (no debt and no collateral).
 *  - Debt > 0: a "borrowed" row — collateral legs add, the USDH debt leg subtracts; `borrowRatePct` is its cost.
 *  - No debt, collateral left: a plain collateral row (not a liability, no borrow rate).
 * A collateral token without a usable price, or one the SDK does not know, adds an UNPRICEABLE leg, so the row's
 * value stays "—" — never a value that leaves collateral out.
 */
export function hubbleLoanToPosition(loan: HubbleLoanFacts): WalletPosition | null {
  const parts: string[] = [];
  const symbols: string[] = [];
  const legs: PositionLeg[] = [];
  // Every amount is below what 4 decimals can show (lamport-level leftovers of a closed loan).
  let allDust = true;
  const add = (symbol: string, mint: string, amount: number) => {
    if (!(amount > 0)) return;
    parts.push(`${fmtAmount(amount)} ${symbol}`);
    // Ignorable dust: named in the text, but not part of the value, the row's name or its icon.
    const dust = HUBBLE_IGNORABLE_DUST[mint];
    if (dust != null && amount < dust) return;
    if (fmt(amount) !== "0") allDust = false;
    symbols.push(symbol);
    legs.push({ mint: PRICEABLE_MINTS.has(mint) ? mint : UNPRICEABLE, uiAmount: amount, side: "long" });
  };
  for (const c of BASE_COLLATERAL) add(c.symbol, c.mint, loan.base[c.key] ?? 0);
  for (const e of loan.extras) {
    const token = ExtraCollateralMap.find((t) => t.id === e.tokenId);
    // (The SDK's list also names the seven tokens above; whatever a loan holds here is in addition to those fields.)
    if (token) add(EXTRA_SYMBOL[token.name] ?? token.name, token.mint, e.amount);
  }
  if (loan.unknownCollateralCount > 0) {
    allDust = false;
    const n = loan.unknownCollateralCount;
    // Beside known tokens: "+1 more". On its own: say what it is, never a "+1 more" with nothing before it.
    parts.push(parts.length > 0 ? `+${n} more` : `${n} unrecognised ${n === 1 ? "token" : "tokens"}`);
    legs.push({ mint: UNPRICEABLE, uiAmount: n, side: "long" });
  }

  const hasDebt = loan.debtUsdh > 0;
  if (!hasDebt && legs.length === 0) return null;
  // A closed loan with only lamport-level leftovers is no row: it would read "<0.0001 mSOL", worth nothing (2026-12-14).
  if (!hasDebt && allDust) return null;
  const collateral = parts.length > 0 ? parts.join(" + ") : "collateral";

  if (!hasDebt) {
    return {
      id: loan.id,
      source: "hubble",
      type: "protocol",
      // One collateral token: the row is named after it. Several: "Collateral".
      // One known collateral token: named after it ("SOL"). Two: both, like a pool ("SOL/mSOL"), so the table shows
      // both logos (Ashot, 2026-12-14). Three or more, or any the SDK does not know: "Collateral".
      symbol: loan.unknownCollateralCount === 0 && (symbols.length === 1 || symbols.length === 2) ? symbols.join("/") : "Collateral",
      // One collateral token: its own icon (SOL, mSOL, …) when the registry has one.
      ...(() => {
        const only = legs.length === 1 ? lookupMint(legs[0].mint)?.icon : undefined;
        return only ? { icon: only } : {};
      })(),
      name: "Hubble Collateral",
      protocol: "Hubble",
      amount: collateral,
      amountNote: "No debt",
      legs,
      detection: "protocol_api",
      valueUsd: null,
      apy: null, // deposited collateral earns nothing on Hubble
      manageUrl: HUBBLE_MANAGE_URL,
      ...(loan.loan ? { hubbleLoan: loan.loan } : {}),
    };
  }

  legs.push({ mint: USDH_MINT, uiAmount: loan.debtUsdh, side: "debt" });
  const bps = loan.stabilityFeeBps;
  return {
    id: loan.id,
    source: "hubble",
    type: "protocol",
    symbol: "USDH",
    name: "Hubble Loan",
    icon: "assets/icons/token/usdh.png",
    protocol: "Hubble",
    side: "borrowed",
    // The collateral on the amount line; the debt on the quieter line under it (Ashot, 2026-12-14).
    amount: collateral,
    amountNote: `${fmtAmount(loan.debtUsdh)} USDH debt`,
    legs,
    detection: "protocol_api",
    valueUsd: null,
    apy: null, // a loan earns nothing; its cost is borrowRatePct
    borrowRatePct: typeof bps === "number" && Number.isFinite(bps) && bps >= 0 ? bps / 100 : null,
    manageUrl: HUBBLE_MANAGE_URL,
    ...(loan.loan ? { hubbleLoan: loan.loan } : {}),
  };
}

/** Raw (smallest-unit) extra collateral the SDK does not know, with an amount: counted, since it cannot be converted. */
function unknownExtraIds(...lists: Array<Array<{ tokenId: unknown; amount: unknown }> | undefined>): number {
  const ids = new Set<number>();
  for (const list of lists) {
    for (const e of list ?? []) {
      const id = num(e.tokenId);
      if (num(e.amount) > 0 && !ExtraCollateralMap.some((t) => t.id === id)) ids.add(id);
    }
  }
  return ids.size;
}

/** A whole number from an SDK amount (a Decimal of base units), exact; 0n when it is not one. */
const big = (v: unknown): bigint => {
  try {
    const t = (v as { toFixed?: (n: number) => string })?.toFixed?.(0) ?? String(v ?? 0);
    return /^-?[0-9]+$/.test(t) ? BigInt(t) : 0n;
  } catch {
    return 0n;
  }
};
const BASE_ORDER = ["sol", "eth", "btc", "srm", "ray", "ftt", "msol"] as const;
/** The seven named fields' decimals (the SDK's own unit constants). */
const BASE_DECIMALS: Record<(typeof BASE_ORDER)[number], number> = { sol: 9, eth: 8, btc: 6, srm: 6, ray: 6, ftt: 6, msol: 9 };

/** The extra collateral tokens' decimals, by the SDK's name (its convertTokenLamportsToDecimal factors). */
const EXTRA_DECIMALS: Record<string, number> = { SOL: 9, ETH: 8, BTC: 6, SRM: 6, RAY: 6, FTT: 6, MSOL: 9, daoSOL: 9, STSOL: 9, scnSOL: 9, wstETH: 8, LDO: 8, KUSDHUSDCORCA: 6, JSOL: 9 };

/** A collateral index → its mint, decimals and display symbol, as far as the SDK knows them. */
function collateralInfo(index: number): { mint: string | null; decimals: number | null; symbol: string | null } {
  if (index < BASE_ORDER.length) {
    const key = BASE_ORDER[index];
    const c = BASE_COLLATERAL.find((b) => b.key === key);
    return { mint: c?.mint ?? null, decimals: BASE_DECIMALS[key], symbol: c?.symbol ?? null };
  }
  const token = ExtraCollateralMap.find((t) => t.id === index);
  if (!token) return { mint: null, decimals: null, symbol: null };
  // The SDK's own unit per token name (convertTokenLamportsToDecimal); an unlisted name stays null.
  const decimals = EXTRA_DECIMALS[token.name] ?? null;
  return { mint: token.mint, decimals, symbol: EXTRA_SYMBOL[token.name] ?? token.name };
}

/** The loan's execution identity from the SDK's account objects (base units throughout), or null when unreadable. */
function hubbleLoanIdentityOf(meta: unknown, market: unknown): HubbleLoanIdentity | null {
  try {
    const m = meta as Record<string, any>;
    const k = market as Record<string, any>;
    const metadata = m.metadataPk?.toBase58?.();
    const marketKey = m.borrowingMarketState?.toBase58?.();
    if (typeof metadata !== "string" || typeof marketKey !== "string") return null;
    const fields = (c: any) => BASE_ORDER.map((f) => big(c?.[f]));
    const extras = [...(m.depositedCollateral?.extraCollaterals ?? []), ...(m.inactiveCollateral?.extraCollaterals ?? [])]
      .map((e: { tokenId: unknown; amount: unknown }) => ({ tokenId: Number(big(e.tokenId)), amount: big(e.amount) }))
      .filter((e: { amount: bigint }) => e.amount > 0n);
    const totals = hubbleLoanRawTotals({
      status: num(m.status),
      borrowedStablecoin: big(m.borrowedStablecoin),
      userStake: big(m.userStake),
      userStablecoinRewardPerToken: big(m.userStablecoinRewardPerToken),
      marketStablecoinRewardPerToken: big(k.stablecoinRewardPerToken),
      deposited: fields(m.depositedCollateral),
      inactive: fields(m.inactiveCollateral),
      extras,
      userCollateralRewardPerToken: fields(m.userCollateralRewardPerToken),
      marketCollateralRewardPerToken: fields(k.collateralRewardPerToken),
    });
    return {
      metadata,
      market: marketKey,
      debtRaw: totals.debtRaw.toString(),
      collateral: totals.collateral.map((c) => ({ index: c.index, raw: c.raw.toString(), ...collateralInfo(c.index) })),
    };
  } catch {
    return null;
  }
}

export async function fetchHubbleLoans(
  connection: Connection,
  owner: string
): Promise<WalletPosition[]> {
  const hubble = new Hubble("mainnet-beta", connection);
  const metas = await hubble.getUserMetadatas(new PublicKey(owner));
  if (metas.length === 0) return [];
  const markets = await hubble.getBorrowingMarketStates();
  const positions: WalletPosition[] = [];

  for (let i = 0; i < metas.length; i++) {
    const meta = metas[i];
    let market = markets.find((m) => m.pubkey.toBase58() === meta.borrowingMarketState.toBase58());
    if (!market) {
      market = await hubble.getBorrowingMarketStateByPubkey(meta.borrowingMarketState);
      markets.push(market);
    }
    const collateral = calculateTotalCollateral(meta, market);
    const base: HubbleLoanFacts["base"] = {};
    for (const c of BASE_COLLATERAL) base[c.key] = num(collateral[c.key]);
    // The market account carries the fee although the SDK's type does not name it.
    const feeBps = (market as unknown as { stabilityFeeBps?: unknown }).stabilityFeeBps;
    const loanIdentity = hubbleLoanIdentityOf(meta, market);
    const position = hubbleLoanToPosition({
      id: `hubble-loan-${meta.metadataPk?.toBase58?.() ?? `${owner}-${i}`}`,
      debtUsdh: num(calculateTotalDebt(meta, market)),
      base,
      extras: (collateral.extraCollaterals ?? []).map((e) => ({ tokenId: num(e.tokenId), amount: num(e.amount) })),
      unknownCollateralCount: unknownExtraIds(meta.depositedCollateral?.extraCollaterals, meta.inactiveCollateral?.extraCollaterals),
      stabilityFeeBps: feeBps == null ? null : num(feeBps),
      ...(loanIdentity ? { loan: loanIdentity } : {}),
    });
    if (position) positions.push(position);
  }

  return positions;
}
