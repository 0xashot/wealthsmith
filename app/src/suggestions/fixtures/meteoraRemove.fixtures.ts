/**
 * meteoraRemove.fixtures — the Meteora Remove lane's server side (2026-12-11).
 *   MRV-1 the rule set accepts a remove as Meteora's SDKs build it — DLMM all (remove + fees + close) and partial;
 *         DAMM v2 all (fees + remove all + close) and partial (remove)
 *   MRV-2 …and refuses everything else: another program or instruction, someone else's token account, another
 *         position or pool, a different bps, a close on a partial / none on "all", a second signer, a costly fee,
 *         the wrong remove kind for DAMM v2
 *   MRV-3 the handler: switch, validation (the caller never names a destination), the builder's refusals, and a plan
 *         only when every transaction passes the rules and its simulation pays in and takes no pool token out
 *   MRV-4 wiring: the local execute server mounts it; the lane is off by default
 *   MRV-5 DAMM v1 (remove only): the SDK's withdraw passes — partial (remove + unwrap) and all (+ the emptied LP
 *         account closed back to the wallet), an LST pool's extra price account included — and everything else is
 *         refused: the one-sided withdraw, another LP amount, another vault or vault program, someone else's LP or
 *         token account, a signer among the extra accounts, a v1 LP close on a partial
 *
 * Synthetic keys throughout; the instruction shapes are the ones the SDKs produced for real positions (probed
 * 2026-12-11: DLMM arc-USDC, DAMM v2 MET-USDC; DAMM v1 SOL-JitoSOL, USDC-USDT, METAV-SOL — simulated, never signed).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Buffer } from "buffer";
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import { METEORA_IX, METEORA_PROGRAMS, METEORA_VAULT_PROGRAM, dammV1VaultShareAccount, verifyMeteoraRemovePlan, walletTokenAccount } from "../meteoraExecution/meteoraRemoveVerification";
import { METEORA_EXECUTION_ENABLED_KEY, METEORA_REMOVE_PLAN_TTL_MS, type MeteoraRemoveExpectation } from "../meteoraExecution/meteoraRemoveContracts";
import { createMeteoraRemoveHandler, type MeteoraRemoveBuild, type MeteoraRemoveSimulation } from "../../server/meteoraExecution/meteoraRemoveHandler";

const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM = new PublicKey("11111111111111111111111111111111");
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const CB = new PublicKey("ComputeBudget111111111111111111111111111111");
const key = (seed: number) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 7))).publicKey;
const WALLET = key(1), OTHER = key(2), POSITION = key(3), POOL = key(4), MINT_A = key(5), MINT_B = key(6), NFT_MINT = key(8), NFT_ACCOUNT = key(9);
const ataOf = (owner: PublicKey, mint: PublicKey) => new PublicKey(walletTokenAccount(owner.toBase58(), mint.toBase58(), TOKEN.toBase58()) as string);
const code = (hex: string, ...rest: Buffer[]) => Buffer.concat([Buffer.from(hex, "hex"), ...rest]);
const m = (pubkey: PublicKey, isSigner = false, isWritable = true) => ({ pubkey, isSigner, isWritable });
const filler = () => m(key(40), false, false);

const ataCreate = (owner: PublicKey, mint: PublicKey, payer = WALLET) =>
  new TransactionInstruction({ programId: ATA, data: Buffer.from([1]), keys: [m(payer, true), m(ataOf(owner, mint)), m(owner, false, false), m(mint, false, false), m(SYSTEM, false, false), m(TOKEN, false, false)] });
const computeLimit = (units: number) => new TransactionInstruction({ programId: CB, data: Buffer.concat([Buffer.from([2]), Buffer.from(Uint32Array.of(units).buffer)]), keys: [] });
const computePrice = (microLamports: bigint) => { const b = Buffer.alloc(9); b[0] = 3; b.writeBigUInt64LE(microLamports, 1); return new TransactionInstruction({ programId: CB, data: b, keys: [] }); };

// ---- DLMM ----
const DL = new PublicKey(METEORA_PROGRAMS.dlmm);
const dlmmRemove = (o: { bps?: number; position?: PublicKey; userA?: PublicKey; sender?: PublicKey } = {}) => {
  const args = Buffer.alloc(10); args.writeInt32LE(-1387, 0); args.writeInt32LE(-1384, 4); args.writeUInt16LE(o.bps ?? 10_000, 8);
  return new TransactionInstruction({ programId: DL, data: code(METEORA_IX.dlmm.removeLiquidityByRange2, args, Buffer.alloc(4)), keys: [
    m(o.position ?? POSITION), m(POOL), filler(), m(o.userA ?? ataOf(WALLET, MINT_A)), m(ataOf(WALLET, MINT_B)), filler(), filler(),
    m(MINT_A, false, false), m(MINT_B, false, false), m(o.sender ?? WALLET, true), m(TOKEN, false, false), m(TOKEN, false, false), m(MEMO, false, false), filler(), m(DL, false, false),
  ] });
};
const dlmmClaimFee = () => new TransactionInstruction({ programId: DL, data: code(METEORA_IX.dlmm.claimFee2, Buffer.alloc(12)), keys: [
  m(POOL), m(POSITION), m(WALLET, true), filler(), filler(), m(ataOf(WALLET, MINT_A)), m(ataOf(WALLET, MINT_B)), m(MINT_A, false, false), m(MINT_B, false, false),
  m(TOKEN, false, false), m(TOKEN, false, false), m(MEMO, false, false), filler(), m(DL, false, false),
] });
const dlmmClose = (rentTo = WALLET) => new TransactionInstruction({ programId: DL, data: code(METEORA_IX.dlmm.closePositionIfEmpty), keys: [m(POSITION), m(WALLET, true), m(rentTo), filler(), m(DL, false, false)] });

// ---- DAMM v2 ----
const V2 = new PublicKey(METEORA_PROGRAMS.damm_v2);
const v2Common = (hex: string, extra: Buffer = Buffer.alloc(0), o: { nft?: PublicKey; userB?: PublicKey } = {}) => new TransactionInstruction({ programId: V2, data: code(hex, extra), keys: [
  filler(), m(POOL), m(POSITION), m(ataOf(WALLET, MINT_A)), m(o.userB ?? ataOf(WALLET, MINT_B)), filler(), filler(), m(MINT_A, false, false), m(MINT_B, false, false),
  m(o.nft ?? NFT_ACCOUNT, false, false), m(WALLET, true), m(TOKEN, false, false), m(TOKEN, false, false), filler(), m(V2, false, false),
] });
const v2Close = () => new TransactionInstruction({ programId: V2, data: code(METEORA_IX.damm_v2.closePosition), keys: [
  m(NFT_MINT), m(NFT_ACCOUNT), m(POOL), m(POSITION), filler(), m(WALLET), m(WALLET, true), m(TOKEN, false, false), filler(), m(V2, false, false),
] });

const tx = (ixs: TransactionInstruction[], payer = WALLET) => {
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: key(50).toBase58(), instructions: ixs }).compileToV0Message();
  return new VersionedTransaction(msg);
};
const b64 = (t: VersionedTransaction) => Buffer.from(t.serialize()).toString("base64");
const expect = (o: Partial<MeteoraRemoveExpectation> = {}): MeteoraRemoveExpectation => ({
  walletPublicKey: WALLET.toBase58(), poolType: "dlmm", pool: POOL.toBase58(), position: POSITION.toBase58(), bps: 10_000,
  tokenA: { mint: MINT_A.toBase58(), program: TOKEN.toBase58(), decimals: 9 }, tokenB: { mint: MINT_B.toBase58(), program: TOKEN.toBase58(), decimals: 6 }, ...o,
});
const V2E = (bps: number) => expect({ poolType: "damm_v2", bps, positionNftMint: NFT_MINT.toBase58(), positionNftAccount: NFT_ACCOUNT.toBase58() });
/* DAMM v1: the position is the LP mint; the pool's vaults; an LST pool's price account (read-only) after the 16. */
const V1 = new PublicKey(METEORA_PROGRAMS.damm_v1), LP_MINT = key(10), V1_POOL = key(11), PRICE_ACCOUNT = key(12), WSOL = new PublicKey("So11111111111111111111111111111111111111112");
const V1_VAULTS = { aVault: key(13).toBase58(), bVault: key(14).toBase58(), aTokenVault: key(15).toBase58(), bTokenVault: key(16).toBase58(), aVaultLpMint: key(17).toBase58(), bVaultLpMint: key(18).toBase58() };
const V1E = (bps: number, lpAmount = "715134508090") => expect({ poolType: "damm_v1", pool: V1_POOL.toBase58(), position: LP_MINT.toBase58(), bps, tokenA: { mint: WSOL.toBase58(), program: TOKEN.toBase58(), decimals: 9 }, dammV1: { ...V1_VAULTS, lpAmount } });
const v1Remove = (o: { hex?: string; lpAmount?: bigint; userLp?: PublicKey; userB?: PublicKey; aVault?: PublicKey; vaultProgram?: PublicKey; extra?: Array<ReturnType<typeof m>> } = {}) => {
  const args = Buffer.alloc(24); args.writeBigUInt64LE(o.lpAmount ?? 715_134_508_090n, 0); args.writeBigUInt64LE(283_994_378_848n, 8); args.writeBigUInt64LE(450_458_703_846n, 16);
  const aVault = o.aVault ?? new PublicKey(V1_VAULTS.aVault), bVault = new PublicKey(V1_VAULTS.bVault);
  return new TransactionInstruction({ programId: V1, data: code(o.hex ?? METEORA_IX.damm_v1.removeBalanceLiquidity, args), keys: [
    m(V1_POOL), m(LP_MINT), m(o.userLp ?? ataOf(WALLET, LP_MINT)), m(new PublicKey(dammV1VaultShareAccount(aVault.toBase58(), V1_POOL.toBase58()) as string)), m(new PublicKey(dammV1VaultShareAccount(V1_VAULTS.bVault, V1_POOL.toBase58()) as string)),
    m(aVault), m(bVault), m(new PublicKey(V1_VAULTS.aVaultLpMint)), m(new PublicKey(V1_VAULTS.bVaultLpMint)), m(new PublicKey(V1_VAULTS.aTokenVault)), m(new PublicKey(V1_VAULTS.bTokenVault)),
    m(ataOf(WALLET, WSOL)), m(o.userB ?? ataOf(WALLET, MINT_B)), m(WALLET, true, false), m(o.vaultProgram ?? new PublicKey(METEORA_VAULT_PROGRAM), false, false), m(TOKEN, false, false),
    ...(o.extra ?? [m(PRICE_ACCOUNT, false, false)]),
  ] });
};
const tokenClose = (account: PublicKey, to = WALLET) => new TransactionInstruction({ programId: TOKEN, data: Buffer.from([9]), keys: [m(account), m(to), m(WALLET, true, false)] });
const V1_ALL = () => tx([ataCreate(WALLET, WSOL), v1Remove(), tokenClose(ataOf(WALLET, WSOL)), tokenClose(ataOf(WALLET, LP_MINT))]);
const DLMM_ALL = () => tx([computeLimit(200_000), ataCreate(WALLET, MINT_A), ataCreate(WALLET, MINT_B), dlmmRemove(), dlmmClaimFee(), dlmmClose()]);
const V2_ALL = () => tx([ataCreate(WALLET, MINT_A), ataCreate(WALLET, MINT_B), v2Common(METEORA_IX.damm_v2.claimPositionFee), v2Common(METEORA_IX.damm_v2.removeAllLiquidity, Buffer.alloc(16)), v2Close()]);

export async function runMeteoraRemoveFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const verdict = (txs: VersionedTransaction[], e: MeteoraRemoveExpectation) => verifyMeteoraRemovePlan(txs.map(b64), e);
  const reasonOf = (txs: VersionedTransaction[], e: MeteoraRemoveExpectation) => { const v = verdict(txs, e); return v.ok ? "ok" : `${v.reason}${v.detail ? `:${v.detail}` : ""}`; };

  /* MRV-1 */
  const all = verdict([DLMM_ALL()], expect());
  add("MRV-1: DLMM remove all, as the SDK builds it (compute, the wallet's token accounts, remove 100%, fees, close) — passes, closes", all.ok && all.closes && all.removes === 1, reasonOf([DLMM_ALL()], expect()));
  const part = [tx([ataCreate(WALLET, MINT_A), dlmmRemove({ bps: 2_500 })])];
  add("MRV-1: DLMM remove 25% (remove only, bps 2,500) — passes, no close", reasonOf(part, expect({ bps: 2_500 })) === "ok", reasonOf(part, expect({ bps: 2_500 })));
  add("MRV-1: DAMM v2 remove all (fees, remove all, close) — passes, closes", reasonOf([V2_ALL()], V2E(10_000)) === "ok", reasonOf([V2_ALL()], V2E(10_000)));
  const v2part = [tx([v2Common(METEORA_IX.damm_v2.removeLiquidity, Buffer.alloc(32))])];
  add("MRV-1: DAMM v2 remove 25% (remove_liquidity) — passes", reasonOf(v2part, V2E(2_500)) === "ok", reasonOf(v2part, V2E(2_500)));
  add("MRV-1: a remove split over two transactions (as a wide DLMM position is), the close in the last — passes",
    reasonOf([tx([dlmmRemove()]), tx([dlmmRemove(), dlmmClaimFee(), dlmmClose()])], expect()) === "ok", "chunked");

  /* MRV-2 */
  const cases: Array<[string, VersionedTransaction[], MeteoraRemoveExpectation, string]> = [
    ["another program in the plan (a memo)", [tx([dlmmRemove(), dlmmClaimFee(), dlmmClose(), new TransactionInstruction({ programId: MEMO, data: Buffer.from("x"), keys: [] })])], expect(), "program_not_allowed"],
    ["a token transfer", [tx([dlmmRemove(), dlmmClose(), new TransactionInstruction({ programId: TOKEN, data: Buffer.from([3, 1, 0, 0, 0, 0, 0, 0, 0]), keys: [m(ataOf(WALLET, MINT_A)), m(ataOf(OTHER, MINT_A)), m(WALLET, true)] })])], expect(), "instruction_not_allowed:token"],
    ["the tokens paid to someone else's account", [tx([dlmmRemove({ userA: ataOf(OTHER, MINT_A) }), dlmmClose()])], expect(), "account_mismatch:dlmm_remove_tokens"],
    ["another position", [tx([dlmmRemove({ position: OTHER }), dlmmClose()])], expect(), "account_mismatch:dlmm_remove"],
    ["a different bps than asked", [tx([dlmmRemove({ bps: 5_000 })])], expect({ bps: 2_500 }), "amount_mismatch:bps"],
    ["a partial remove that closes", [tx([dlmmRemove({ bps: 2_500 }), dlmmClose()])], expect({ bps: 2_500 }), "structure:partial_closes"],
    ["\"all\" without a close", [tx([dlmmRemove(), dlmmClaimFee()])], expect(), "structure:all_without_close"],
    ["a close whose deposit goes to someone else", [tx([dlmmRemove(), dlmmClose(OTHER)])], expect(), "account_mismatch:dlmm_close"],
    ["a token account created for someone else", [tx([ataCreate(OTHER, MINT_A), dlmmRemove(), dlmmClose()])], expect(), "account_mismatch:ata"],
    ["a second signer", [tx([dlmmRemove({ sender: OTHER }), dlmmClose()])], expect(), "signer_mismatch"],
    ["another fee payer", [tx([dlmmRemove(), dlmmClose()], OTHER)], expect(), "signer_mismatch"],
    ["a network fee over the cap", [tx([computeLimit(1_400_000), computePrice(10_000_000n), dlmmRemove(), dlmmClose()])], expect(), "fee_too_high"],
    ["a close before a later remove", [tx([dlmmRemove(), dlmmClose()]), tx([dlmmRemove()])], expect(), "structure:close_before_remove"],
    ["nothing removed", [tx([computeLimit(200_000)])], expect({ bps: 2_500 }), "structure:no_remove"],
    ["DAMM v2: remove_liquidity for \"all\"", [tx([v2Common(METEORA_IX.damm_v2.removeLiquidity, Buffer.alloc(32)), v2Close()])], V2E(10_000), "amount_mismatch:remove_kind"],
    ["DAMM v2: another position NFT account", [tx([v2Common(METEORA_IX.damm_v2.removeAllLiquidity, Buffer.alloc(16), { nft: OTHER }), v2Close()])], V2E(10_000), "account_mismatch:damm_v2_position"],
    ["DAMM v2: token B to someone else", [tx([v2Common(METEORA_IX.damm_v2.removeAllLiquidity, Buffer.alloc(16), { userB: ataOf(OTHER, MINT_B) }), v2Close()])], V2E(10_000), "account_mismatch:damm_v2_tokens"],
    ["a DLMM instruction in a DAMM v2 plan", [tx([dlmmRemove(), v2Close()])], V2E(10_000), "program_not_allowed"],
  ];
  for (const [label, txs, e, want] of cases) {
    const got = reasonOf(txs, e);
    add(`MRV-2: refused — ${label}`, got === want || (want === "program_not_allowed" && got.startsWith("program_not_allowed")), `${got} (want ${want})`);
  }

  /* MRV-3 */
  const ON = (k: string) => (k === METEORA_EXECUTION_ENABLED_KEY ? "true" : undefined);
  const body = { actionId: "a1", walletPublicKey: WALLET.toBase58(), poolType: "dlmm", position: POSITION.toBase58(), bps: 10_000 };
  const okBuild = async (): Promise<MeteoraRemoveBuild> => ({ ok: true, expectation: expect(), transactions: [DLMM_ALL()] });
  const sim = (deltaA: bigint, lamports: bigint, ok = true) => async (): Promise<MeteoraRemoveSimulation> => ({ ok, lamportsDelta: lamports, tokenDelta: new Map([[MINT_A.toBase58(), deltaA], [MINT_B.toBase58(), 5n]]) });
  const h = (o: { build?: () => Promise<MeteoraRemoveBuild>; simulate?: () => Promise<MeteoraRemoveSimulation>; env?: (k: string) => string | undefined } = {}) =>
    createMeteoraRemoveHandler({ env: o.env ?? ON, build: o.build ?? okBuild, simulate: o.simulate ?? sim(100n, 57_000_000n), now: () => 1_000_000, planId: () => "p1" });
  const r = async (handler: ReturnType<typeof h>, b: unknown, method = "POST") => handler({ method, body: b });

  const offR = await r(h({ env: () => undefined }), body);
  add("MRV-3: off unless METEORA_EXECUTION_ENABLED is \"true\" — 503 execution_disabled, nothing built", offR.status === 503 && offR.body.error === "execution_disabled", JSON.stringify(offR));
  const bad: Array<[string, unknown, string]> = [
    ["the caller names the pool", { ...body, pool: POOL.toBase58() }, "destination_not_selectable"],
    ["the caller names a destination account", { ...body, tokenAccount: "x" }, "destination_not_selectable"],
    ["an RPC URL", { ...body, rpcUrl: "https://x" }, "arbitrary_url_not_allowed"],
    ["a private key", { ...body, secretKey: "x" }, "credential_in_request"],
    ["an unknown pool type", { ...body, poolType: "raydium_clmm" }, "invalid_pool_type"],  // was "damm_v1" until v1 was added (2026-12-11)
    ["bps 0", { ...body, bps: 0 }, "invalid_amount"],
    ["bps 10,001", { ...body, bps: 10_001 }, "invalid_amount"],
    ["bps 12.5", { ...body, bps: 12.5 }, "invalid_amount"],
    ["no wallet", { ...body, walletPublicKey: "nope" }, "invalid_wallet"],
  ];
  for (const [label, b, want] of bad) { const x = await r(h(), b); add(`MRV-3: 400 ${want} — ${label}`, x.status === 400 && x.body.error === want, JSON.stringify(x)); }
  const get = await r(h(), body, "GET");
  add("MRV-3: GET → 405", get.status === 405, JSON.stringify(get));
  const noPos = await r(h({ build: async () => ({ ok: false, error: "no_position" }) }), body);
  const locked = await r(h({ build: async () => ({ ok: false, error: "locked" }) }), body);
  add("MRV-3: a position the wallet does not hold → 422 no_position; vesting / locked liquidity on \"all\" → 422 locked",
    noPos.status === 422 && noPos.body.error === "no_position" && locked.status === 422 && locked.body.error === "locked", `${JSON.stringify(noPos)} ${JSON.stringify(locked)}`);
  const plan = await r(h(), body);
  add("MRV-3: a plan — the transactions as built, closes, what the simulation paid in, the fee, 25 s to approve",
    plan.status === 200 && plan.body.closes === true && plan.body.transactions.length === 1 && plan.body.transactions[0] === b64(DLMM_ALL())
      && JSON.stringify(plan.body.receive) === JSON.stringify([{ mint: MINT_A.toBase58(), raw: "100", decimals: 9, priceUsd: null }, { mint: MINT_B.toBase58(), raw: "5", decimals: 6, priceUsd: null }])
      && Date.parse(plan.body.expiresAt) - 1_000_000 === METEORA_REMOVE_PLAN_TTL_MS && plan.body.pool === POOL.toBase58(), JSON.stringify(plan.status === 200 ? { ...plan.body, transactions: plan.body.transactions.length } : plan));
  const takesToken = await r(h({ simulate: sim(-1n, 0n) }), body);
  const drains = await r(h({ simulate: sim(100n, -50_000_000n) }), body);
  const simFails = await r(h({ simulate: sim(100n, 0n, false) }), body);
  add("MRV-3: no plan when a simulation takes a pool token out, drains SOL beyond fee + new accounts, or fails",
    [takesToken, drains, simFails].every((x) => x.status === 503 && x.body.error === "unavailable"), [takesToken, drains, simFails].map((x) => x.status).join(","));
  const breaksRules = await r(h({ build: async () => ({ ok: true, expectation: expect(), transactions: [tx([dlmmRemove({ userA: ataOf(OTHER, MINT_A) }), dlmmClose()])] }) }), body);
  const answersOther = await r(h({ build: async () => ({ ok: true, expectation: expect({ position: OTHER.toBase58() }), transactions: [DLMM_ALL()] }) }), body);
  add("MRV-3: no plan when the built transactions break the rules, or the builder answers for another position",
    breaksRules.status === 503 && answersOther.status === 503, `${breaksRules.status} ${answersOther.status}`);
  const tooMany = await r(h({ build: async () => ({ ok: true, expectation: expect(), transactions: [tx([dlmmRemove()]), tx([dlmmRemove()]), tx([dlmmRemove()]), tx([dlmmRemove()]), tx([dlmmRemove(), dlmmClose()])] }) }), body);
  add("MRV-3: more than 4 transactions (approvals) → 422 too_many_transactions", tooMany.status === 422 && tooMany.body.error === "too_many_transactions", JSON.stringify(tooMany));

  /* MRV-5 */
  const v1All = verdict([V1_ALL()], V1E(10_000));
  add("MRV-5: DAMM v1 withdraw all, as the SDK builds it (the wallet's account, remove both tokens, unwrap SOL) + the emptied LP account closed to the wallet — passes, closes",
    v1All.ok && v1All.closes && v1All.removes === 1, reasonOf([V1_ALL()], V1E(10_000)));
  const v1Part = [tx([v1Remove({ lpAmount: 178_783_627_022n }), tokenClose(ataOf(WALLET, WSOL))])];
  add("MRV-5: DAMM v1 withdraw 25% (remove + unwrap, LP account kept) — passes, no close", reasonOf(v1Part, V1E(2_500, "178783627022")) === "ok", reasonOf(v1Part, V1E(2_500, "178783627022")));
  add("MRV-5: DAMM v1 on a pool with no price account (16 accounts, as USDC-USDT / METAV-SOL) — passes",
    reasonOf([tx([v1Remove({ extra: [] }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000)) === "ok", "no extra");
  const v1Cases: Array<[string, VersionedTransaction[], MeteoraRemoveExpectation, string]> = [
    ["the one-sided withdraw (remove_liquidity_single_side)", [tx([v1Remove({ hex: "5454b142feb90afb" }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "instruction_not_allowed:damm_v1:5454b142feb90afb"],
    ["another LP amount than planned", [tx([v1Remove({ lpAmount: 1n }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "amount_mismatch:lp_amount"],
    ["another vault", [tx([v1Remove({ aVault: OTHER }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "account_mismatch:damm_v1_vaults"],
    ["another vault program", [tx([v1Remove({ vaultProgram: MEMO }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "account_mismatch:damm_v1_pool"],
    ["LP burned from someone else's account", [tx([v1Remove({ userLp: ataOf(OTHER, LP_MINT) }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "account_mismatch:damm_v1_lp"],
    ["token B to someone else", [tx([v1Remove({ userB: ataOf(OTHER, MINT_B) }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "account_mismatch:damm_v1_tokens"],
    ["three extra accounts", [tx([v1Remove({ extra: [m(PRICE_ACCOUNT, false, false), m(key(20), false, false), m(key(21), false, false)] }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "account_mismatch:damm_v1_extra"],
    ["a partial withdraw that closes the LP account", [tx([v1Remove({ lpAmount: 178_783_627_022n }), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(2_500, "178783627022"), "structure:partial_closes"],
    ["\"all\" leaving the LP account open", [tx([v1Remove()])], V1E(10_000), "structure:all_without_close"],
    ["the LP account's deposit to someone else", [tx([v1Remove(), tokenClose(ataOf(WALLET, LP_MINT), OTHER)])], V1E(10_000), "account_mismatch:unwrap"],
    ["closing another token account of the wallet", [tx([v1Remove(), tokenClose(ataOf(WALLET, MINT_B))])], V1E(10_000), "account_mismatch:unwrap"],
    ["a DAMM v2 instruction in a v1 plan", [tx([v2Common(METEORA_IX.damm_v2.removeAllLiquidity, Buffer.alloc(16)), tokenClose(ataOf(WALLET, LP_MINT))])], V1E(10_000), "program_not_allowed"],
  ];
  for (const [label, txs, e, want] of v1Cases) {
    const got = reasonOf(txs, e);
    add(`MRV-5: DAMM v1 refused — ${label}`, got === want || (want === "program_not_allowed" && got.startsWith("program_not_allowed")), `${got} (want ${want})`);
  }

  /* MRV-4 */
  const server = readFileSync(join(process.cwd(), "src/server/swapExecution/executionServer.ts"), "utf8");
  add("MRV-4: the local execute server mounts POST /api/meteora-remove (its own handler and switch)",
    server.includes('req.url?.startsWith("/api/meteora-remove")') && server.includes("createMeteoraRemoveHandlerFromEnv(env"), "mounted");
  add("MRV-4: the handler's switch key is METEORA_EXECUTION_ENABLED and \"true\" is the only value that turns it on",
    METEORA_EXECUTION_ENABLED_KEY === "METEORA_EXECUTION_ENABLED" && (await r(h({ env: (k) => (k === METEORA_EXECUTION_ENABLED_KEY ? "TRUE" : undefined) }), body)).status === 503, "switch");
  return checks;
}
