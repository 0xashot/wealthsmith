/**
 * meteoraAddClient — SERVER-ONLY. Quotes and builds a Meteora Add with Meteora's own SDKs (`@meteora-ag/dlmm`,
 * `@meteora-ag/cp-amm-sdk`), from the chain (2026-12-12). Never signs.
 *
 * The caller named a pool type, a position, what it typed (one token's amount, or Max), its two spending limits and a
 * wallet. Here, from the chain:
 *   - OWNERSHIP first, as Withdraw does: DLMM — the position account is the DLMM program's and its owner is the wallet;
 *     DAMM v2 — the position is among those whose NFT the wallet holds. Otherwise `no_position`.
 *   - Which tokens the range takes now: both, or only one when today's price is outside the position's range.
 *   - THE OTHER AMOUNT FOLLOWS. DLMM: spread evenly across the position's whole range (Meteora's "Spot", Ashot
 *     2026-12-12) — the SDK's autoFill for that shape. DAMM v2: the pool's own deposit quote.
 *   - MAX: the most that fits BOTH limits.
 *   - An amount above its limit is refused (`over_limit`) — the limits are the user's spare funds and never exceeded.
 *   - The plan: DLMM add_liquidity_by_strategy2 over the position's range; DAMM v2 add_liquidity with its liquidity
 *     computed from 99% of the amounts (room for a small price move) and the full amounts as its maximums.
 * Every transaction is compiled as v0, wallet-paid, with a fresh blockhash and no lookup table.
 */
import { Connection, PublicKey, TransactionMessage, VersionedTransaction, type Transaction } from "@solana/web3.js";
import { METEORA_ADD_PRICE_ROOM_BPS, type MeteoraAddExpectation, type MeteoraAddQuote, type MeteoraAddRequest, type MeteoraAddSides } from "../../suggestions/meteoraExecution/meteoraAddContracts";
import { METEORA_PROGRAMS } from "../../suggestions/meteoraExecution/meteoraRemoveVerification";
import DLMM, { StrategyType, autoFillXByStrategy, autoFillYByStrategy } from "@meteora-ag/dlmm";
import * as sdk from "@meteora-ag/cp-amm-sdk";
import BN from "bn.js";

/** DLMM position account: lb_pair @8, owner @40. */
const DLMM_POSITION_PAIR_OFFSET = 8;
const DLMM_POSITION_OWNER_OFFSET = 40;
/** DLMM: how far the active bin may move before the add is refused on-chain (percent, the SDK's input). */
const DLMM_ACTIVE_BIN_SLIPPAGE_PCT = 1;

export type MeteoraAddBuildError = "no_position" | "invalid_position" | "over_limit" | "wrong_side" | "nothing_to_add" | "unavailable";

export type MeteoraAddQuoteResult = { ok: true; quote: MeteoraAddQuote } | { ok: false; error: MeteoraAddBuildError };
export type MeteoraAddBuildResult =
  | { ok: true; quote: MeteoraAddQuote; expectation: MeteoraAddExpectation; transactions: VersionedTransaction[] }
  | { ok: false; error: MeteoraAddBuildError };

function toV0(tx: Transaction, payer: PublicKey, blockhash: string): VersionedTransaction {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: tx.instructions }).compileToV0Message();
  return new VersionedTransaction(message);
}

const bn = (raw: string) => new BN(raw);
const minBn = (a: BN, b: BN) => (a.lt(b) ? a : b);

/** The amounts for what was typed (or Max), given which sides the range takes and how one side follows from the other. */
function amountsFor(req: MeteoraAddRequest, sides: MeteoraAddSides, otherFromA: (a: BN) => BN, otherFromB: (b: BN) => BN): { a: BN; b: BN } | { error: MeteoraAddBuildError } {
  const limitA = bn(req.limits.a);
  const limitB = bn(req.limits.b);
  if ("max" in req.input) {
    if (sides === "a_only") return { a: limitA, b: new BN(0) };
    if (sides === "b_only") return { a: new BN(0), b: limitB };
    const b = otherFromA(limitA);
    if (b.lte(limitB)) return { a: limitA, b };
    return { a: minBn(otherFromB(limitB), limitA), b: limitB };
  }
  const typed = bn(req.input.raw);
  if (req.input.side === "a") {
    if (sides === "b_only") return { error: "wrong_side" };
    return { a: typed, b: sides === "a_only" ? new BN(0) : otherFromA(typed) };
  }
  if (sides === "a_only") return { error: "wrong_side" };
  return { a: sides === "b_only" ? new BN(0) : otherFromB(typed), b: typed };
}

function checked(req: MeteoraAddRequest, amounts: { a: BN; b: BN } | { error: MeteoraAddBuildError }): { a: BN; b: BN } | { error: MeteoraAddBuildError } {
  if ("error" in amounts) return amounts;
  // Max with nothing to spare answers zeros (the dialog then says which token is missing); a typed amount or a plan
  // with nothing in it is refused.
  if (amounts.a.isZero() && amounts.b.isZero() && !(req.mode === "quote" && "max" in req.input)) return { error: "nothing_to_add" };
  if (amounts.a.gt(bn(req.limits.a)) || amounts.b.gt(bn(req.limits.b))) return { error: "over_limit" };
  return amounts;
}

interface DlmmContext { kind: "dlmm"; dlmm: DLMM; pair: PublicKey; lower: number; upper: number; sides: MeteoraAddSides; quote: (req: MeteoraAddRequest) => { a: BN; b: BN } | { error: MeteoraAddBuildError } }
interface DammV2Context { kind: "damm_v2"; amm: sdk.CpAmm; pool: Awaited<ReturnType<sdk.CpAmm["fetchPoolState"]>>; poolKey: PublicKey; nftAccount: PublicKey; tokenAProgram: PublicKey; tokenBProgram: PublicKey; decimalsA: number; decimalsB: number; sides: MeteoraAddSides; deposit: (inAmount: BN, isTokenA: boolean) => { other: BN; liquidityDelta: BN }; quote: (req: MeteoraAddRequest) => { a: BN; b: BN } | { error: MeteoraAddBuildError } }

async function dlmmContext(connection: Connection, wallet: PublicKey, position: PublicKey): Promise<DlmmContext | { error: MeteoraAddBuildError }> {
  const info = await connection.getAccountInfo(position, "confirmed");
  if (info == null) return { error: "no_position" };
  if (info.owner.toBase58() !== METEORA_PROGRAMS.dlmm || info.data.length < DLMM_POSITION_OWNER_OFFSET + 32) return { error: "invalid_position" };
  const pair = new PublicKey(info.data.subarray(DLMM_POSITION_PAIR_OFFSET, DLMM_POSITION_PAIR_OFFSET + 32));
  if (!new PublicKey(info.data.subarray(DLMM_POSITION_OWNER_OFFSET, DLMM_POSITION_OWNER_OFFSET + 32)).equals(wallet)) return { error: "no_position" };
  const dlmm = await DLMM.create(connection, pair);
  const { userPositions } = await dlmm.getPositionsByUserAndLbPair(wallet);
  const held = userPositions.find((p) => p.publicKey.equals(position));
  if (!held) return { error: "no_position" };
  const lower = held.positionData.lowerBinId;
  const upper = held.positionData.upperBinId;
  const active = await dlmm.getActiveBin();
  const sides: MeteoraAddSides = active.binId > upper ? "b_only" : active.binId < lower ? "a_only" : "both";
  const binStep = dlmm.lbPair.binStep;
  // The even shape across the WHOLE range: the other token follows (the SDK's own autoFill for Spot).
  const fromA = (a: BN) => autoFillYByStrategy(active.binId, binStep, a, active.xAmount, active.yAmount, lower, upper, StrategyType.Spot);
  const fromB = (b: BN) => autoFillXByStrategy(active.binId, binStep, b, active.xAmount, active.yAmount, lower, upper, StrategyType.Spot);
  return { kind: "dlmm", dlmm, pair, lower, upper, sides, quote: (req) => checked(req, amountsFor(req, sides, fromA, fromB)) };
}

async function dammV2Context(connection: Connection, wallet: PublicKey, position: PublicKey): Promise<DammV2Context | { error: MeteoraAddBuildError }> {
  const amm = new sdk.CpAmm(connection);
  const mine = (await amm.getPositionsByUser(wallet)).find((p) => p.position.equals(position));
  if (!mine) return { error: "no_position" };
  const poolKey = mine.positionState.pool;
  const pool = await amm.fetchPoolState(poolKey);
  const tokenAProgram = sdk.getTokenProgram(pool.tokenAFlag);
  const tokenBProgram = sdk.getTokenProgram(pool.tokenBFlag);
  const [decimalsA, decimalsB] = await Promise.all([
    sdk.getTokenDecimals(connection, pool.tokenAMint, tokenAProgram),
    sdk.getTokenDecimals(connection, pool.tokenBMint, tokenBProgram),
  ]);
  // A concentrated pool priced outside its range takes one token only.
  const sides: MeteoraAddSides = pool.sqrtPrice.lte(pool.sqrtMinPrice) ? "a_only" : pool.sqrtPrice.gte(pool.sqrtMaxPrice) ? "b_only" : "both";
  const deposit = (inAmount: BN, isTokenA: boolean) => {
    const q = amm.getDepositQuote({
      inAmount, isTokenA, minSqrtPrice: pool.sqrtMinPrice, maxSqrtPrice: pool.sqrtMaxPrice, sqrtPrice: pool.sqrtPrice,
      collectFeeMode: pool.collectFeeMode, tokenAAmount: pool.tokenAAmount, tokenBAmount: pool.tokenBAmount, liquidity: pool.liquidity,
    });
    return { other: q.outputAmount, liquidityDelta: q.liquidityDelta };
  };
  return {
    kind: "damm_v2", amm, pool, poolKey, nftAccount: mine.positionNftAccount, tokenAProgram, tokenBProgram, decimalsA, decimalsB, sides, deposit,
    quote: (req) => checked(req, amountsFor(req, sides, (a) => deposit(a, true).other, (b) => deposit(b, false).other)),
  };
}

async function contextFor(connection: Connection, req: MeteoraAddRequest) {
  const wallet = new PublicKey(req.walletPublicKey);
  const position = new PublicKey(req.position);
  return { wallet, position, ctx: req.poolType === "dlmm" ? await dlmmContext(connection, wallet, position) : await dammV2Context(connection, wallet, position) };
}

function quoteOf(req: MeteoraAddRequest, ctx: DlmmContext | DammV2Context, amounts: { a: BN; b: BN }): MeteoraAddQuote {
  if (ctx.kind === "dlmm") {
    const d = ctx.dlmm;
    return {
      poolType: "dlmm", position: req.position, sides: ctx.sides, amountA: amounts.a.toString(), amountB: amounts.b.toString(),
      tokenA: { mint: d.tokenX.publicKey.toBase58(), program: d.tokenX.owner.toBase58(), decimals: d.tokenX.mint.decimals },
      tokenB: { mint: d.tokenY.publicKey.toBase58(), program: d.tokenY.owner.toBase58(), decimals: d.tokenY.mint.decimals },
    };
  }
  return {
    poolType: "damm_v2", position: req.position, sides: ctx.sides, amountA: amounts.a.toString(), amountB: amounts.b.toString(),
    tokenA: { mint: ctx.pool.tokenAMint.toBase58(), program: ctx.tokenAProgram.toBase58(), decimals: ctx.decimalsA },
    tokenB: { mint: ctx.pool.tokenBMint.toBase58(), program: ctx.tokenBProgram.toBase58(), decimals: ctx.decimalsB },
  };
}

/** The amounts only — what was typed and what follows (or both at Max). Nothing is built. */
export async function quoteMeteoraAdd(connection: Connection, req: MeteoraAddRequest): Promise<MeteoraAddQuoteResult> {
  try {
    const { ctx } = await contextFor(connection, req);
    if ("error" in ctx) return { ok: false, error: ctx.error };
    const amounts = ctx.quote(req);
    if ("error" in amounts) return { ok: false, error: amounts.error };
    return { ok: true, quote: quoteOf(req, ctx, amounts) };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/** The quote, then the plan's one transaction. Never signs. */
export async function buildMeteoraAdd(connection: Connection, req: MeteoraAddRequest): Promise<MeteoraAddBuildResult> {
  try {
    const { wallet, position, ctx } = await contextFor(connection, req);
    if ("error" in ctx) return { ok: false, error: ctx.error };
    const amounts = ctx.quote(req);
    if ("error" in amounts) return { ok: false, error: amounts.error };
    const quote = quoteOf(req, ctx, amounts);
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    if (ctx.kind === "dlmm") {
      const tx = await ctx.dlmm.addLiquidityByStrategy({
        positionPubKey: position, totalXAmount: amounts.a, totalYAmount: amounts.b,
        strategy: { minBinId: ctx.lower, maxBinId: ctx.upper, strategyType: StrategyType.Spot },
        user: wallet, slippage: DLMM_ACTIVE_BIN_SLIPPAGE_PCT,
      });
      return {
        ok: true, quote,
        expectation: {
          walletPublicKey: req.walletPublicKey, poolType: "dlmm", pool: ctx.pair.toBase58(), position: req.position,
          tokenA: quote.tokenA, tokenB: quote.tokenB, maxA: quote.amountA, maxB: quote.amountB,
          reserveA: ctx.dlmm.lbPair.reserveX.toBase58(), reserveB: ctx.dlmm.lbPair.reserveY.toBase58(), lowerBinId: ctx.lower, upperBinId: ctx.upper,
        },
        transactions: [toV0(tx, wallet, blockhash)],
      };
    }
    // DAMM v2: the liquidity from 99% of the leading amount, so it still fits if the price moves a little; the full
    // amounts are the maximums the program may take.
    const lead = ctx.sides === "b_only" || (!("max" in req.input) && req.input.side === "b") ? { amount: amounts.b, isA: false } : { amount: amounts.a, isA: true };
    const room = lead.amount.muln(10_000 - METEORA_ADD_PRICE_ROOM_BPS).divn(10_000);
    const { liquidityDelta } = ctx.deposit(room, lead.isA);
    if (liquidityDelta.isZero()) return { ok: false, error: "nothing_to_add" };
    const p = ctx.pool;
    const tx = await ctx.amm.addLiquidity({
      owner: wallet, position, pool: ctx.poolKey, positionNftAccount: ctx.nftAccount, liquidityDelta,
      maxAmountTokenA: amounts.a, maxAmountTokenB: amounts.b, tokenAAmountThreshold: amounts.a, tokenBAmountThreshold: amounts.b,
      tokenAMint: p.tokenAMint, tokenBMint: p.tokenBMint, tokenAVault: p.tokenAVault, tokenBVault: p.tokenBVault,
      tokenAProgram: ctx.tokenAProgram, tokenBProgram: ctx.tokenBProgram,
    });
    return {
      ok: true, quote,
      expectation: {
        walletPublicKey: req.walletPublicKey, poolType: "damm_v2", pool: ctx.poolKey.toBase58(), position: req.position,
        tokenA: quote.tokenA, tokenB: quote.tokenB, maxA: quote.amountA, maxB: quote.amountB,
        reserveA: p.tokenAVault.toBase58(), reserveB: p.tokenBVault.toBase58(), positionNftAccount: ctx.nftAccount.toBase58(),
      },
      transactions: [toV0(tx, wallet, blockhash)],
    };
  } catch {
    return { ok: false, error: "unavailable" };
  }
}

/** What the add's simulation did: the wallet's SOL, the wallet's two token accounts, and the pool's two reserves. */
export interface MeteoraAddSimulationEffect {
  ok: boolean;
  lamportsDelta: bigint;
  /** mint → raw change of the wallet's own account for it. */
  tokenDelta: Map<string, bigint>;
  /** Raw change of the pool's reserve for each side — what actually went in. */
  reserveDelta: { a: bigint; b: bigint };
}

const TOKEN_AMOUNT_OFFSET = 64;
const tokenRaw = (data: Uint8Array | null | undefined): bigint =>
  data == null || data.length < TOKEN_AMOUNT_OFFSET + 8 ? 0n : Buffer.from(data).readBigUInt64LE(TOKEN_AMOUNT_OFFSET);

/** Simulate the add and read the wallet's SOL, its two token accounts and the pool's two reserves, before and after. */
export async function simulateMeteoraAdd(connection: Connection, tx: VersionedTransaction, wallet: string, tokens: Array<{ mint: string; account: string }>, reserves: { a: string; b: string }): Promise<MeteoraAddSimulationEffect> {
  const addresses = [wallet, ...tokens.map((t) => t.account), reserves.a, reserves.b];
  const before = await connection.getMultipleAccountsInfo(addresses.map((a) => new PublicKey(a)), "confirmed");
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses } });
  const none = { ok: false, lamportsDelta: 0n, tokenDelta: new Map<string, bigint>(), reserveDelta: { a: 0n, b: 0n } };
  if (sim.value.err != null || sim.value.accounts == null) return none;
  const after = sim.value.accounts;
  const rawAfter = (i: number) => (after[i] == null ? 0n : tokenRaw(Buffer.from(after[i]!.data[0], "base64")));
  const tokenDelta = new Map<string, bigint>();
  tokens.forEach((t, i) => tokenDelta.set(t.mint, rawAfter(i + 1) - tokenRaw(before[i + 1]?.data)));
  const ra = tokens.length + 1;
  return {
    ok: true,
    lamportsDelta: BigInt(after[0]?.lamports ?? 0) - BigInt(before[0]?.lamports ?? 0),
    tokenDelta,
    reserveDelta: { a: rawAfter(ra) - tokenRaw(before[ra]?.data), b: rawAfter(ra + 1) - tokenRaw(before[ra + 1]?.data) },
  };
}
