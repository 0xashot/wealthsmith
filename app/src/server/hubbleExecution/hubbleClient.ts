/**
 * hubbleClient — SERVER-ONLY. Builds the UNSIGNED transaction of a Hubble Repay / Withdraw / Close from the chain,
 * and simulates it (2026-12-15).
 *
 * The caller named a loan (its UserMetadata account), an action and — for repay — an amount. Here, from the chain:
 *   - OWNERSHIP first: the account is Hubble's, a UserMetadata, and its owner field is the wallet. Otherwise
 *     `no_position` — whatever a client shows.
 *   - Everything the instructions name, from the accounts that name it: the loan → its market → the market's global
 *     config and vault table; the collateral's mint and vault by index from the vault table; the price account from
 *     the global config; the PSM from its own PDA ["PSM", USDC] and the market it names. Nothing is written in but the
 *     program id and the USDH / USDC mints (hubbleContracts).
 *   - The amounts: debt and collateral in base units (hubbleServerLoanTotals, the reader's own math, mirrored), the wallet's USDH
 *     and USDC (planHubbleRepay decides the conversion), the PSM's fee and room, the protocol's pause switches.
 * The transaction is compiled as v0, wallet-paid, with a fresh blockhash and no lookup table.
 *
 * Account layouts are the IDL's (borrowing.json 0.1.23), offsets after the 8-byte discriminator, checked against the
 * live accounts 2026-12-15. Every account read checks its owner (the Hubble program) and its discriminator first.
 */
import { Buffer } from "buffer";
import { Connection, PublicKey, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import {
  HUBBLE_PROGRAM_ID, USDC_MINT, USDH_MINT, type HubbleCollateralExpectation, type HubbleExpectation, type HubbleRequest,
} from "../../suggestions/hubbleExecution/hubbleContracts";
import { TOKEN_PROGRAM, hubblePlanInstructions, hubblePsmReserveAddress, hubbleWalletTokenAccount } from "../../suggestions/hubbleExecution/hubbleInstructions";
import { planHubbleRepay, hubbleIsCollateralDust, hubbleRepayMaxRaw } from "../../suggestions/hubbleExecution/hubbleAmounts";

/**
 * PURE. A loan's debt and collateral in base units — the SAME math as the reader's hubbleLoanRawTotals (wallet/hubble.ts),
 * kept here so the execution server never loads Hubble's SDK (the reader imports it; its scope dependency stays out of
 * the server bundle). The fixtures hold the two copies equal (HBX-4). Debt = borrowed + pending (rounded up);
 * collateral = deposited + inactive + pending (rounded down); pending only for an active loan (status 1).
 */
export function hubbleServerLoanTotals(l: {
  status: number; borrowedStablecoin: bigint; userStake: bigint; userStablecoinRewardPerToken: bigint; marketStablecoinRewardPerToken: bigint;
  deposited: bigint[]; inactive: bigint[]; extras: Array<{ tokenId: number; amount: bigint }>; userCollateralRewardPerToken: bigint[]; marketCollateralRewardPerToken: bigint[];
}): { debtRaw: bigint; collateral: Array<{ index: number; raw: bigint }> } {
  const SCALE = 1_000_000_000_000_000n;
  const active = l.status === 1;
  const diff = l.marketStablecoinRewardPerToken - l.userStablecoinRewardPerToken;
  const pendingDebt = active && diff > 0n ? (diff * l.userStake + SCALE - 1n) / SCALE : 0n;
  const byIndex = new Map<number, bigint>();
  const put = (index: number, raw: bigint) => { if (raw > 0n) byIndex.set(index, (byIndex.get(index) ?? 0n) + raw); };
  for (let i = 0; i < 7; i++) {
    const cdiff = (l.marketCollateralRewardPerToken[i] ?? 0n) - (l.userCollateralRewardPerToken[i] ?? 0n);
    const pending = active && cdiff > 0n ? (cdiff * l.userStake) / SCALE : 0n;
    put(i, (l.deposited[i] ?? 0n) + (l.inactive[i] ?? 0n) + pending);
  }
  for (const e of l.extras) put(e.tokenId, e.amount);
  return { debtRaw: l.borrowedStablecoin + pendingDebt, collateral: [...byIndex].sort((a, b) => a[0] - b[0]).map(([index, raw]) => ({ index, raw })) };
}

/** Account discriminators (sha256("account:<Name>")[0..8]), hex. */
export const HUBBLE_ACCOUNT = {
  userMetadata: "9dd6dceb6287ab1c",
  borrowingMarketState: "de158f3c78d8f956",
  globalConfig: "95089ccaa0fcb0d9",
  borrowingVaults: "bb423459a061c493",
  psmReserve: "033734b2e1c4da7a",
} as const;

/** Byte offsets (from the start of the account data, discriminator included). */
const UM = { status: 9, metadataPk: 18, owner: 50, market: 82, inactive: 146, deposited: 330, borrowed: 514, stake: 522, collRpt: 530, stableRpt: 898, size: 994 } as const;
const MK = { stablecoinMint: 112, stablecoinMintAuthority: 144, collRpt: 8872, stableRpt: 9240, globalConfig: 9296, borrowingVaults: 9328, size: 17464 } as const;
const GC = { blockWithdrawCollateral: 138, blockPsmMint: 146, emergencyMode: 147, scopePrices: 213, size: 1188 } as const;
const BV = { burningVault: 72, burningVaultAuthority: 104, collateralVaults: 216, collateralMints: 16216, collateralVaultsAuthority: 34376, slots: 500, size: 38416 } as const;
/**
 * PsmReserve. `capUsdh*` is its withdrawalCapUsdh (WithdrawalCaps: configCapacity i64, currentTotal i64,
 * lastIntervalStartTimestamp u64, configIntervalLengthSeconds u64) — how much USDH the PSM may mint per interval
 * (live 2026-12-15: 1,000,000 USDH per 8 hours; a burn lowers currentTotal, a mint raises it).
 */
const PSM = {
  market: 17, deposited: 49, maxCapacity: 57, otherMint: 74, vault: 106,
  capUsdhCapacity: 178, capUsdhCurrent: 186, capUsdhStart: 194, capUsdhInterval: 202,
  mintFeeBps: 242, treasury: 258, size: 434,
} as const;
/** A user's collateral amounts: seven u64 named fields, then eight {tokenId u64, amount u64}. */
const COLLATERAL_EXTRA_SLOTS = 8;
const DEFAULT_KEY = "11111111111111111111111111111111";

const key = (d: Uint8Array, o: number) => new PublicKey(d.subarray(o, o + 32)).toBase58();
const u64 = (d: Uint8Array, o: number) => Buffer.from(d.subarray(o, o + 8)).readBigUInt64LE(0);
const u128 = (d: Uint8Array, o: number) => u64(d, o) + (u64(d, o + 8) << 64n);
const i64 = (d: Uint8Array, o: number) => Buffer.from(d.subarray(o, o + 8)).readBigInt64LE(0);
const disc = (d: Uint8Array) => Buffer.from(d.subarray(0, 8)).toString("hex");

/** An account as the decoders need it: its owner program and its data. */
export interface HubbleAccount {
  owner: string;
  data: Uint8Array;
}

function isHubble(a: HubbleAccount | null, discriminator: string, size: number): a is HubbleAccount {
  return a != null && a.owner === HUBBLE_PROGRAM_ID && a.data.length >= size && disc(a.data) === discriminator;
}

function collateralAmounts(d: Uint8Array, at: number): { base: bigint[]; extras: Array<{ tokenId: number; amount: bigint }> } {
  const base = Array.from({ length: 7 }, (_, i) => u64(d, at + i * 8));
  const extras: Array<{ tokenId: number; amount: bigint }> = [];
  for (let i = 0; i < COLLATERAL_EXTRA_SLOTS; i++) {
    const o = at + 56 + i * 16;
    const amount = u64(d, o + 8);
    if (amount > 0n) extras.push({ tokenId: Number(u64(d, o)), amount });
  }
  return { base, extras };
}

/** PURE. The loan account: who owns it, its market, and its debt and collateral in base units. */
export function decodeHubbleLoan(account: HubbleAccount | null, marketAccount: HubbleAccount | null): {
  owner: string; market: string; metadataPk: string; debtRaw: bigint; collateral: Array<{ index: number; raw: bigint }>;
} | null {
  if (!isHubble(account, HUBBLE_ACCOUNT.userMetadata, UM.size) || !isHubble(marketAccount, HUBBLE_ACCOUNT.borrowingMarketState, MK.size)) return null;
  const d = account.data;
  const m = marketAccount.data;
  const deposited = collateralAmounts(d, UM.deposited);
  const inactive = collateralAmounts(d, UM.inactive);
  const totals = hubbleServerLoanTotals({
    status: d[UM.status],
    borrowedStablecoin: u64(d, UM.borrowed),
    userStake: u64(d, UM.stake),
    userStablecoinRewardPerToken: u128(d, UM.stableRpt),
    marketStablecoinRewardPerToken: u128(m, MK.stableRpt),
    deposited: deposited.base,
    inactive: inactive.base,
    extras: [...deposited.extras, ...inactive.extras],
    userCollateralRewardPerToken: Array.from({ length: 7 }, (_, i) => u128(d, UM.collRpt + i * 16)),
    marketCollateralRewardPerToken: Array.from({ length: 7 }, (_, i) => u128(m, MK.collRpt + i * 16)),
  });
  return { owner: key(d, UM.owner), market: key(d, UM.market), metadataPk: key(d, UM.metadataPk), ...totals };
}

/** PURE. The loan's owner field, without its market — the first thing checked. */
export function hubbleLoanOwner(account: HubbleAccount | null): { owner: string; market: string } | null {
  if (!isHubble(account, HUBBLE_ACCOUNT.userMetadata, UM.size)) return null;
  return { owner: key(account.data, UM.owner), market: key(account.data, UM.market) };
}

/**
 * PURE. The USDH the PSM may still mint in its current interval (its withdrawalCapUsdh), or null when no cap is set
 * (configCapacity ≤ 0 — then the deposit room alone limits it, and the simulation catches anything else). An interval
 * that has run out starts again at 0; without a clock (`nowUnixSec` absent) the current total is kept — the safe side.
 */
export function hubblePsmUsdhCapLeft(psm: Uint8Array, nowUnixSec?: number): bigint | null {
  if (psm.length < PSM.size) return null;
  const capacity = i64(psm, PSM.capUsdhCapacity);
  if (capacity <= 0n) return null;
  const interval = u64(psm, PSM.capUsdhInterval);
  const elapsed = nowUnixSec != null && interval > 0n && BigInt(Math.floor(nowUnixSec)) >= u64(psm, PSM.capUsdhStart) + interval;
  const left = capacity - (elapsed ? 0n : i64(psm, PSM.capUsdhCurrent));
  return left > 0n ? left : 0n;
}

/** A token account's balance (SPL layout: mint @0, owner @32, amount @64), when it is the wallet's own for this mint. */
function tokenBalance(a: { data: Uint8Array } | null, wallet: string, mint: string): bigint {
  if (a == null || a.data.length < 72) return 0n;
  if (key(a.data, 0) !== mint || key(a.data, 32) !== wallet) return 0n;
  return u64(a.data, 64);
}

export type HubbleBuildError =
  | "no_position" | "invalid_position" | "has_debt" | "no_debt" | "no_collateral" | "not_enough_funds"
  | "conversion_unavailable" | "conversion_capacity" | "paused" | "too_many_tokens" | "unavailable";

export type HubbleBuildResult =
  | { ok: true; expectation: HubbleExpectation; transaction: VersionedTransaction; debtRaw: bigint }
  | { ok: false; error: HubbleBuildError };

/** Everything read from the chain for one request (the RPC part of the build), so the planning below stays pure. */
export interface HubbleChainRead {
  metadata: HubbleAccount | null;
  market: HubbleAccount | null;
  globalConfig: HubbleAccount | null;
  borrowingVaults: HubbleAccount | null;
  psmReserve: HubbleAccount | null;
  /** The market the PSM names, and its global config (for psm_mint's accounts). */
  psmMarket: HubbleAccount | null;
  psmGlobalConfig: HubbleAccount | null;
  /** The wallet's own USDH / USDC token accounts. */
  usdhAccount: { data: Uint8Array } | null;
  usdcAccount: { data: Uint8Array } | null;
  /** Each collateral mint the vault table names, by address. */
  mints: Map<string, HubbleAccount | null>;
  /** The time of the read (unix seconds), for the PSM's per-interval cap. Absent → the cap's current total is kept. */
  nowUnixSec?: number;
}

/** PURE. The addresses the second read needs, from the first (the loan, the market, the vault table). */
export function hubbleCollateralMintsToRead(loan: { collateral: Array<{ index: number }> }, borrowingVaults: HubbleAccount | null): string[] | null {
  if (!isHubble(borrowingVaults, HUBBLE_ACCOUNT.borrowingVaults, BV.size)) return null;
  const out: string[] = [];
  for (const c of loan.collateral) {
    if (c.index >= BV.slots) return null;
    out.push(key(borrowingVaults.data, BV.collateralMints + c.index * 32));
  }
  return out;
}

/** PURE. The expectation for a request, from what the chain said. */
export function planHubbleExpectation(req: HubbleRequest, read: HubbleChainRead): { ok: true; expectation: HubbleExpectation; debtRaw: bigint } | { ok: false; error: HubbleBuildError } {
  const w = req.walletPublicKey;
  const owner = hubbleLoanOwner(read.metadata);
  if (owner == null) return { ok: false, error: read.metadata == null ? "no_position" : "invalid_position" };
  if (owner.owner !== w) return { ok: false, error: "no_position" };
  const loan = decodeHubbleLoan(read.metadata, read.market);
  if (loan == null || loan.metadataPk !== req.metadata) return { ok: false, error: "unavailable" };
  const m = (read.market as HubbleAccount).data;
  if (key(m, MK.stablecoinMint) !== USDH_MINT) return { ok: false, error: "unavailable" };
  const globalConfigKey = key(m, MK.globalConfig);
  const vaultsKey = key(m, MK.borrowingVaults);
  if (!isHubble(read.globalConfig, HUBBLE_ACCOUNT.globalConfig, GC.size) || !isHubble(read.borrowingVaults, HUBBLE_ACCOUNT.borrowingVaults, BV.size)) return { ok: false, error: "unavailable" };
  const gc = read.globalConfig.data;
  const bv = read.borrowingVaults.data;
  if (gc[GC.emergencyMode] !== 0) return { ok: false, error: "paused" };

  const repays = req.action === "repay" || req.action === "close";
  const withdraws = req.action === "withdraw" || req.action === "close";
  if (req.action === "withdraw" && loan.debtRaw > 0n) return { ok: false, error: "has_debt" };
  if (repays && loan.debtRaw <= 0n) return { ok: false, error: "no_debt" };
  if (withdraws && loan.collateral.length === 0) return { ok: false, error: "no_collateral" };
  if (withdraws && gc[GC.blockWithdrawCollateral] !== 0) return { ok: false, error: "paused" };

  const collateral: HubbleCollateralExpectation[] = [];
  if (withdraws) {
    for (const c of loan.collateral) {
      if (c.index > 255 || c.index >= BV.slots) return { ok: false, error: "unavailable" };
      const mint = key(bv, BV.collateralMints + c.index * 32);
      // Ignorable dust (FTT / SRM / Sollet BTC crumbs from old liquidations) stays in the loan, as the row ignores it:
      // one unpriceable crumb must not fail the whole withdrawal (review finding 2, 2026-12-15).
      if (hubbleIsCollateralDust(mint, c.raw)) continue;
      const vault = key(bv, BV.collateralVaults + c.index * 32);
      const mintAccount = read.mints.get(mint) ?? null;
      if (mint === DEFAULT_KEY || vault === DEFAULT_KEY || mint === USDH_MINT || mint === USDC_MINT) return { ok: false, error: "unavailable" };
      // Classic SPL token mints only (the program's token account is the classic token program's).
      if (mintAccount == null || mintAccount.owner !== TOKEN_PROGRAM || mintAccount.data.length < 82) return { ok: false, error: "unavailable" };
      collateral.push({ index: c.index, mint, vault, decimals: mintAccount.data[44], raw: c.raw.toString() });
    }
    if (collateral.length === 0) return { ok: false, error: "no_collateral" };
  }

  let repayRaw: string | null = null;
  let psm: HubbleExpectation["psm"] = null;
  if (repays) {
    const asked = req.action === "close" ? hubbleRepayMaxRaw(loan.debtRaw) : BigInt(req.amountRaw ?? "0");
    const reserveOk = isHubble(read.psmReserve, HUBBLE_ACCOUNT.psmReserve, PSM.size) && key(read.psmReserve.data, PSM.otherMint) === USDC_MINT;
    const p = reserveOk ? (read.psmReserve as HubbleAccount).data : null;
    const psmMarketOk = p != null && isHubble(read.psmMarket, HUBBLE_ACCOUNT.borrowingMarketState, MK.size) && isHubble(read.psmGlobalConfig, HUBBLE_ACCOUNT.globalConfig, GC.size);
    const state = p != null && psmMarketOk
      ? {
          mintFeeBps: Number(u64(p, PSM.mintFeeBps)),
          // The deposit room (USDC in) and the per-interval mint cap (USDH out), whichever is smaller. Comparing the USDC
          // in against the USDH cap errs safe by the fee (0 today).
          capacityLeftRaw: (() => {
            const room = u64(p, PSM.maxCapacity) > u64(p, PSM.deposited) ? u64(p, PSM.maxCapacity) - u64(p, PSM.deposited) : 0n;
            const cap = hubblePsmUsdhCapLeft(p, read.nowUnixSec);
            return cap != null && cap < room ? cap : room;
          })(),
          blocked: gc[GC.blockPsmMint] !== 0 || (read.psmGlobalConfig as HubbleAccount).data[GC.blockPsmMint] !== 0,
        }
      : { mintFeeBps: 0, capacityLeftRaw: 0n, blocked: true };
    const funding = planHubbleRepay({
      debtRaw: loan.debtRaw,
      amountRaw: asked,
      usdhHeldRaw: tokenBalance(read.usdhAccount, w, USDH_MINT),
      usdcHeldRaw: tokenBalance(read.usdcAccount, w, USDC_MINT),
      psm: state,
    });
    if (!funding.ok) {
      if (funding.reason === "nothing_owed") return { ok: false, error: "no_debt" };
      if (funding.reason === "invalid_amount") return { ok: false, error: "unavailable" };
      return { ok: false, error: funding.reason };
    }
    // Closing repays everything: the whole debt and its buffer, never less.
    if (req.action === "close" && funding.repayRaw !== hubbleRepayMaxRaw(loan.debtRaw)) return { ok: false, error: "not_enough_funds" };
    repayRaw = funding.repayRaw.toString();
    if (funding.convertRaw > 0n && p != null) {
      const pm = (read.psmMarket as HubbleAccount).data;
      psm = {
        reserve: hubblePsmReserveAddress(),
        market: key(p, PSM.market),
        globalConfig: key(pm, MK.globalConfig),
        vault: key(p, PSM.vault),
        treasuryVaultOtherStable: key(p, PSM.treasury),
        usdhMintAuthority: key(pm, MK.stablecoinMintAuthority),
        amountRaw: funding.usdcInRaw.toString(),
        feeRaw: funding.psmFeeRaw.toString(),
      };
      if (key(pm, MK.stablecoinMint) !== USDH_MINT) return { ok: false, error: "conversion_unavailable" };
    }
  }

  const expectation: HubbleExpectation = {
    walletPublicKey: w,
    action: req.action,
    metadata: req.metadata,
    market: loan.market,
    globalConfig: globalConfigKey,
    borrowingVaults: vaultsKey,
    stablecoinMintAuthority: key(m, MK.stablecoinMintAuthority),
    burningVault: key(bv, BV.burningVault),
    burningVaultAuthority: key(bv, BV.burningVaultAuthority),
    collateralVaultsAuthority: key(bv, BV.collateralVaultsAuthority),
    scopePrices: key(gc, GC.scopePrices),
    repayRaw,
    psm,
    collateral,
  };
  return { ok: true, expectation, debtRaw: loan.debtRaw };
}

/** PURE. The plan's one transaction: v0, paid by the wallet, no lookup table. Null when it does not fit in one. */
export function compileHubbleTransaction(e: HubbleExpectation, blockhash: string): VersionedTransaction | null {
  try {
    const message = new TransactionMessage({ payerKey: new PublicKey(e.walletPublicKey), recentBlockhash: blockhash, instructions: hubblePlanInstructions(e) }).compileToV0Message();
    const tx = new VersionedTransaction(message);
    tx.serialize(); // throws when it is larger than a transaction may be
    return tx;
  } catch {
    return null;
  }
}

const asAccount = (a: { owner: PublicKey; data: Buffer } | null): HubbleAccount | null => (a == null ? null : { owner: a.owner.toBase58(), data: Uint8Array.from(a.data) });

/** Builds from the chain (4 batched reads), then plans and compiles. Every failure is a refusal, never a throw. */
export async function buildHubble(connection: Connection, req: HubbleRequest): Promise<HubbleBuildResult> {
  try {
    const w = req.walletPublicKey;
    const usdhAta = hubbleWalletTokenAccount(w, USDH_MINT);
    const usdcAta = hubbleWalletTokenAccount(w, USDC_MINT);
    if (usdhAta == null || usdcAta == null) return { ok: false, error: "unavailable" };
    const pk = (a: string) => new PublicKey(a);
    const [metaInfo, usdhInfo, usdcInfo, psmInfo] = await connection.getMultipleAccountsInfo([pk(req.metadata), pk(usdhAta), pk(usdcAta), pk(hubblePsmReserveAddress())], "confirmed");
    const metadata = asAccount(metaInfo);
    const owner = hubbleLoanOwner(metadata);
    if (owner == null) return { ok: false, error: metadata == null ? "no_position" : "invalid_position" };
    if (owner.owner !== w) return { ok: false, error: "no_position" };
    const psmReserve = asAccount(psmInfo);
    const psmMarketKey = psmReserve && isHubble(psmReserve, HUBBLE_ACCOUNT.psmReserve, PSM.size) ? key(psmReserve.data, PSM.market) : null;
    const [marketInfo, psmMarketInfo] = await connection.getMultipleAccountsInfo([pk(owner.market), pk(psmMarketKey ?? owner.market)], "confirmed");
    const market = asAccount(marketInfo);
    const psmMarket = psmMarketKey ? asAccount(psmMarketInfo) : null;
    if (!isHubble(market, HUBBLE_ACCOUNT.borrowingMarketState, MK.size)) return { ok: false, error: "unavailable" };
    const psmGcKey = psmMarket && isHubble(psmMarket, HUBBLE_ACCOUNT.borrowingMarketState, MK.size) ? key(psmMarket.data, MK.globalConfig) : key(market.data, MK.globalConfig);
    const [gcInfo, bvInfo, psmGcInfo] = await connection.getMultipleAccountsInfo([pk(key(market.data, MK.globalConfig)), pk(key(market.data, MK.borrowingVaults)), pk(psmGcKey)], "confirmed");
    const borrowingVaults = asAccount(bvInfo);
    const loan = decodeHubbleLoan(metadata, market);
    if (loan == null) return { ok: false, error: "unavailable" };
    const mintKeys = req.action === "repay" ? [] : hubbleCollateralMintsToRead(loan, borrowingVaults);
    if (mintKeys == null) return { ok: false, error: "unavailable" };
    const mintInfos = mintKeys.length > 0 ? await connection.getMultipleAccountsInfo(mintKeys.map(pk), "confirmed") : [];
    const read: HubbleChainRead = {
      metadata, market, globalConfig: asAccount(gcInfo), borrowingVaults, psmReserve, psmMarket, psmGlobalConfig: asAccount(psmGcInfo),
      usdhAccount: usdhInfo ? { data: Uint8Array.from(usdhInfo.data) } : null,
      usdcAccount: usdcInfo ? { data: Uint8Array.from(usdcInfo.data) } : null,
      mints: new Map(mintKeys.map((k, i) => [k, asAccount(mintInfos[i] ?? null)])),
      nowUnixSec: Date.now() / 1000,
    };
    const planned = planHubbleExpectation(req, read);
    if (!planned.ok) return planned;
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const transaction = compileHubbleTransaction(planned.expectation, blockhash);
    if (transaction == null) return { ok: false, error: "too_many_tokens" };
    return { ok: true, expectation: planned.expectation, transaction, debtRaw: planned.debtRaw };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/** One simulation's effect on the wallet. */
export interface HubbleSimulationEffect {
  ok: boolean;
  lamportsDelta: bigint;
  /** Per watched mint: the wallet's token balance change (base units, signed). */
  tokenDelta: Map<string, bigint>;
  /** The loan's stored debt after the transaction (borrowed USDH, base units), when the loan account was readable. */
  debtAfterRaw: bigint | null;
  /**
   * The simulation RAN and the program refused the transaction (not an RPC failure). E.g. a collateral token whose
   * price Hubble's oracle no longer updates (stSOL, JSOL were 1–2 years stale, 2026-12-15) may fail a withdrawal;
   * the handler answers simulation_failed so the user is pointed to Hubble's own site (review finding 2).
   */
  programError?: boolean;
}

/**
 * Simulates the transaction (no signature check, the latest blockhash) and reads, before and after: the wallet's SOL,
 * its token accounts for the watched mints, and the loan account.
 */
/**
 * The loan's debt after a simulated transaction, from the loan account as the simulation returns it.
 * FOUND IN THE OWNER'S REAL TEST (2026-12-16, close-loan card → "Couldn't prepare it"): when a withdrawal empties a
 * loan that owes nothing, Hubble's own WithdrawCollateral DELETES the loan account and refunds its rent (simulated on
 * mainnet: 2,889,150 lamports → 0, no data, back with the System Program). A deleted loan owes nothing, so it reads as
 * a debt of 0 — before this, it read as "unreadable" and every close was refused. An account that is present but is
 * not a Hubble loan (or the simulation not returning it at all) stays null: unreadable, refused.
 */
const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
export function hubbleDebtAfter(account: { lamports: number; owner: string; data: [string, string] | string[] } | null): bigint | null {
  if (account == null) return null;
  const data = Buffer.from(account.data[0] ?? "", "base64");
  if (account.lamports === 0 && data.length === 0 && account.owner === SYSTEM_PROGRAM_ID) return 0n;
  return data.length >= UM.size && disc(data) === HUBBLE_ACCOUNT.userMetadata ? u64(data, UM.borrowed) : null;
}

export async function simulateHubble(connection: Connection, tx: VersionedTransaction, wallet: string, metadata: string, mints: string[]): Promise<HubbleSimulationEffect> {
  const tokenAccounts = mints.map((m) => hubbleWalletTokenAccount(wallet, m) as string);
  const addresses = [wallet, metadata, ...tokenAccounts];
  const before = await connection.getMultipleAccountsInfo(addresses.map((a) => new PublicKey(a)), "confirmed");
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses } });
  const none: HubbleSimulationEffect = { ok: false, lamportsDelta: 0n, tokenDelta: new Map(), debtAfterRaw: null };
  if (sim.value.err != null) return { ...none, programError: true };
  if (sim.value.accounts == null) return none;
  const after = sim.value.accounts;
  const lamportsDelta = BigInt(after[0]?.lamports ?? 0) - BigInt(before[0]?.lamports ?? 0);
  const debtAfterRaw = hubbleDebtAfter(after[1] ?? null);
  const tokenDelta = new Map<string, bigint>();
  mints.forEach((mint, i) => {
    const post = after[i + 2];
    const postRaw = post == null ? 0n : tokenBalance({ data: Buffer.from(post.data[0], "base64") }, wallet, mint);
    const pre = before[i + 2];
    tokenDelta.set(mint, postRaw - tokenBalance(pre ? { data: Uint8Array.from(pre.data) } : null, wallet, mint));
  });
  return { ok: true, lamportsDelta, tokenDelta, debtAfterRaw };
}
