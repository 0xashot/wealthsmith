/**
 * hubbleExit.fixtures — the Hubble exit lane (hubbleDecision AMENDED 2026-12-15): server, rules, amounts, row data.
 *   HBX-1 the rule set accepts what Hubble's own app sends for a full exit (its real 2026-11-21 transaction's exact
 *         instruction sequence and data, on the real protocol accounts, a synthetic wallet) and what our builder
 *         makes: close (conversion + repay + withdraw SOL and mSOL + unwrap), repay alone, withdraw alone
 *   HBX-2 …and refuses everything else: another owner, collateral to someone else's account, an extra instruction,
 *         a second signer, another program, another instruction code, another amount or collateral index, a token
 *         withdrawn twice or left out, the steps out of order, SOL left wrapped or unwrapped to someone else, a
 *         conversion nobody asked for or into someone else's account, an account created for someone else or for a
 *         token the plan does not move, a costly fee, a legacy transaction, an expectation that does not add up
 *   HBX-3 amounts: repay Max = debt + 0.1% (at least 0.01 USDH); USDH held first, the shortfall from USDC via the PSM
 *         (its fee rounded against us), not enough → refused, PSM off / full → refused; Withdraw only with no debt
 *   HBX-4 the chain read: the loan's debt and collateral in base units (pending redistribution included, rounded
 *         safe), its owner first (another wallet's loan → no_position), every address from the accounts that name
 *         it (market → config / vault table; collateral mint and vault by index; PSM from its PDA), the pause switches
 *   HBX-5 the handler: switch first (exactly "true"), validation (the caller never names a destination or an amount
 *         for withdraw / close), the builder's refusals as 422s, and a plan only when the bytes pass the rules and
 *         the simulation moves the wallet's money only as the plan says
 *   HBX-6 wiring: the local execute server mounts POST /api/hubble-execute, the dev proxy forwards it, off by default
 *   HBX-7 the row carries the loan's execution identity (hubbleLoan) on both kinds of Hubble row, the legs unchanged
 *   HBX-8 the exit card (hubbleExitSuggestion): one per loan with collateral — a loan with debt → close, a repaid loan →
 *         withdraw all; the wording says why (the live rate, left out when unread) and what comes back; Safety review
 *         "4.05 / 10" · "Not passed" (AMENDED 2026-12-15: was "Not reviewed"); pure dust skipped, an unpriced loan kept;
 *         nothing else suggests anything about a Hubble row
 *   HBX-9 the card's review: Keep beside Close Loan / Withdraw All, straight to the shared review (HubbleFlow); a close
 *         the wallet can't pay for stays greyed with the reason; the walkthrough's two exit-card states run the
 *         production rail on the pretend seam; the wording is marked for review
 *
 * Synthetic wallets; the protocol accounts are mainnet's (read 2026-12-15; public program state).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Buffer } from "buffer";
import { AddressLookupTableAccount, Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import type { FixtureCheck } from "./fixtureCheck";
import {
  HUBBLE_EXECUTION_ENABLED_KEY, HUBBLE_PLAN_TTL_MS, HUBBLE_PROGRAM_ID, USDC_MINT, USDH_MINT, WSOL_MINT,
  type HubbleExpectation, type HubbleRequest,
} from "../hubbleExecution/hubbleContracts";
import {
  ATA_PROGRAM, HUBBLE_IX, SYSTEM_PROGRAM, TOKEN_PROGRAM, hubbleCloseWsolIx, hubbleComputeLimitIx, hubbleComputePriceIx, hubbleCreateAtaIx,
  hubblePlanInstructions, hubblePsmMintIx, hubblePsmReserveAddress, hubbleRepayIx, hubbleSyncNativeIx, hubbleWalletTokenAccount, hubbleWithdrawIx,
} from "../hubbleExecution/hubbleInstructions";
import { verifyHubbleInstructions, verifyHubblePlan } from "../hubbleExecution/hubbleVerification";
import { decodeKaminoLendTransaction } from "../lendExecution/kaminoLendVerification";
import {
  HUBBLE_MAX_PSM_FEE_BPS, HUBBLE_WITHDRAW_DUST_RAW, hubbleIsCollateralDust, hubblePsmUsdcInRaw, hubbleRepayMaxRaw, hubbleWithdrawState, hubbleWithdrawableCollateral, planHubbleRepay,
} from "../hubbleExecution/hubbleAmounts";
import { HUBBLE_ACCOUNT, compileHubbleTransaction, hubblePsmUsdhCapLeft, hubbleServerLoanTotals, planHubbleExpectation, type HubbleAccount, type HubbleChainRead } from "../../server/hubbleExecution/hubbleClient";
import { createHubbleHandler, type HubbleDeps } from "../../server/hubbleExecution/hubbleHandler";
import type { HubbleSimulationEffect } from "../../server/hubbleExecution/hubbleClient";
import { HUBBLE_IGNORABLE_DUST, hubbleLoanRawTotals, hubbleLoanToPosition } from "../../wallet/hubble";
import { MIN_HUBBLE_EXIT_USD, deriveHubbleExitSuggestions, hubbleExitBlockedReason, hubbleExitSuggestionId, hubbleExitWalletStables } from "../hubbleExitSuggestion";
import { HUBBLE_DECISION } from "../hubbleDecision";
import { HUBBLE_ASSESSMENT_OUTCOME, HUBBLE_RUBRIC_V1_ASSESSMENT_ID } from "../hubbleRubricV1Assessment";
import { CATEGORY_PRIORITY } from "../topPick";
import { toSuggestionCards } from "../toSuggestionCard";
import { HUBBLE_WALKTHROUGH_ROWS } from "../../pages/hubbleWalkthroughFixtures";
import { HUBBLE_EXIT_GROUP, STAKE_STATES, buildStakeWalkthroughRail } from "../../pages/stakeWalkthroughFixtures";
import { HUBBLE_EXIT_SAFETY_TOOLTIP, HUBBLE_NOT_ENOUGH_FUNDS } from "../../state/approvedCopy";
import type { WalletPosition } from "../../wallet/walletPosition";
import { bufferFixture, allocationFixture, inputsFor, solPosition, FIXTURE_GENERATED_AT } from "./engineFixtureHarness";

/** The approved Safety review tooltip, verbatim from vetting-2026-12-15-hubble/rows_final.json → tooltip (approved 2026-12-15). */
const HUBBLE_REVIEW_TOOLTIP = "Hubble’s audits predate the code now running, which isn’t public. A small council can change the terms of existing loans with no delay, and use has fallen about 97% since 2022.";
const key = (seed: number) => Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 11))).publicKey.toBase58();
const WALLET = key(1), OTHER = key(2), METADATA = key(3), BLOCKHASH = key(50);
const MSOL_MINT = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So";
const FTT_MINT = "AGFEad2et2ZJif9jaGpdMixQqvW5i81aBdvKe7PHNfz3"; // Sollet FTT, collateral index 5
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const SYSVAR_RENT = "SysvarRent111111111111111111111111111111111";
/* Mainnet protocol accounts — the ones Hubble's own app named in its full exit (2026-11-21), read again 2026-12-15. */
const P = {
  market: "YSp9bJpQom2HA7VThxYZX9pNwrcBH88NBcBNWs5yskR",
  globalConfig: "8HuhMF7ppoYdPD9fAdn9d9ZU1rL4ipty6CJEcZ5F17o1",
  borrowingVaults: "EUEukBTF2X4gtFzkAJaqBcxUVbrSLn2yxLDBuKJj5JoZ",
  mintAuthority: "AkzcmXAWWmGnVmyEfW5eeaHdUUrE9yxGaS2GmtV5UEMq",
  burningVault: "Ec7EqbEzbY5EW18E3scKoqYMYw6EGxySrRDpmCrs95e3",
  burningVaultAuthority: "9wyZzZ77wg9JR25yiJi4333Fb2t3jiEVUGHoDZS6cdrE",
  solVault: "68yQyYj4YymoiQ644LVyRdvWLpw9xsjp67kmZhLMGnQp",
  msolVault: "9FWk5tni1jv6muvuUeh2JJdcfGcuzShkh2Ashzr6QWch",
  collateralVaultsAuthority: "HZYHFagpyCqXuQjrSCN2jWrMHTVHPf9VWP79UGyvo95L",
  scopePrices: "3NJYftD5sjVfxSnUdZ1wVML8f3aC6mp1CXCL6L7TnU8C",
  psmVault: "3U8M83jrC9knHGSG6NehgLtbwykgrE6sozu4yzKMhJwN",
  psmTreasury: "HoXoFnNsqEyczV9Ppzgt7aTnfd6LjLM3yyqKoty5dSFi",
  /* synthetic: the FTT vault (index 5) */
  fttVault: "11111111111111111111111111111115",
};
/* The real exit's amounts (repay 116.172310 USDH, withdraw 12.814775635 SOL) and its exact instruction data. */
const REAL_REPAY = "116172310";
const REAL_WITHDRAW = "12814775635";
const REAL_REPAY_DATA = "e05d904d3d11893616a6ec0600000000";
const REAL_WITHDRAW_DATA = "7387a86a8bd68a9653f5d1fb0200000000";

const ataOf = (owner: string, mint: string) => hubbleWalletTokenAccount(owner, mint) as string;
const expectation = (o: Partial<HubbleExpectation> = {}): HubbleExpectation => ({
  walletPublicKey: WALLET, action: "close", metadata: METADATA, market: P.market, globalConfig: P.globalConfig, borrowingVaults: P.borrowingVaults,
  stablecoinMintAuthority: P.mintAuthority, burningVault: P.burningVault, burningVaultAuthority: P.burningVaultAuthority,
  collateralVaultsAuthority: P.collateralVaultsAuthority, scopePrices: P.scopePrices, repayRaw: REAL_REPAY, psm: null,
  collateral: [{ index: 0, mint: WSOL_MINT, vault: P.solVault, decimals: 9, raw: REAL_WITHDRAW }], ...o,
});
const PSM = (amountRaw: string, feeRaw = "0") => ({
  reserve: hubblePsmReserveAddress(), market: P.market, globalConfig: P.globalConfig, vault: P.psmVault, treasuryVaultOtherStable: P.psmTreasury,
  usdhMintAuthority: P.mintAuthority, amountRaw, feeRaw,
});
const MSOL = { index: 6, mint: MSOL_MINT, vault: P.msolVault, decimals: 9, raw: "2500000000" };

const v0 = (ixs: TransactionInstruction[], payer = WALLET) =>
  new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(payer), recentBlockhash: BLOCKHASH, instructions: ixs }).compileToV0Message());
const b64 = (t: VersionedTransaction) => Buffer.from(t.serialize()).toString("base64");
const reasonOf = (txs: VersionedTransaction[], e: HubbleExpectation) => {
  const r = verifyHubblePlan(txs.map(b64), e);
  return r.ok ? "ok" : `${r.reason}${r.detail ? `:${r.detail}` : ""}`;
};
const m = (pubkey: string, isSigner = false, isWritable = true) => ({ pubkey: new PublicKey(pubkey), isSigner, isWritable });
/** Rebuild an instruction with one change. */
const edit = (ix: TransactionInstruction, f: { programId?: string; data?: Buffer; keys?: (k: TransactionInstruction["keys"]) => TransactionInstruction["keys"] }) =>
  new TransactionInstruction({ programId: f.programId ? new PublicKey(f.programId) : ix.programId, data: f.data ?? Buffer.from(ix.data), keys: f.keys ? f.keys(ix.keys.map((k) => ({ ...k }))) : ix.keys });
const swapKey = (i: number, to: string, signer?: boolean) => (k: TransactionInstruction["keys"]) => { k[i] = { pubkey: new PublicKey(to), isSigner: signer ?? k[i].isSigner, isWritable: k[i].isWritable }; return k; };

/** Hubble's own app's full exit, as it sent it: price, limit, create wSOL (the old create, rent sysvar last), sync, repay, withdraw, close. */
const appExit = (wallet = WALLET) => {
  const e = expectation({ walletPublicKey: wallet });
  const legacyCreate = new TransactionInstruction({ programId: new PublicKey(ATA_PROGRAM), data: Buffer.alloc(0), keys: [
    m(wallet, true), m(ataOf(wallet, WSOL_MINT)), m(wallet, false, false), m(WSOL_MINT, false, false), m(SYSTEM_PROGRAM, false, false), m(TOKEN_PROGRAM, false, false), m(SYSVAR_RENT, false, false),
  ] });
  return [hubbleComputePriceIx(375_000n), hubbleComputeLimitIx(200_000), legacyCreate, hubbleSyncNativeIx(wallet), hubbleRepayIx(e, REAL_REPAY), hubbleWithdrawIx(e, e.collateral[0]), hubbleCloseWsolIx(wallet)];
};

/* ---- synthetic account bytes, at the IDL's offsets (hubbleClient) ---- */
const put = (d: Buffer, at: number, pk: string) => new PublicKey(pk).toBuffer().copy(d, at);
const disc = (d: Buffer, hex: string) => Buffer.from(hex, "hex").copy(d, 0);
const hub = (data: Buffer): HubbleAccount => ({ owner: HUBBLE_PROGRAM_ID, data: Uint8Array.from(data) });
const u128 = (d: Buffer, at: number, v: bigint) => { d.writeBigUInt64LE(v & 0xffffffffffffffffn, at); d.writeBigUInt64LE(v >> 64n, at + 8); };
function userMetadata(o: { owner?: string; status?: number; borrowed?: bigint; sol?: bigint; msol?: bigint; ftt?: bigint; inactiveSol?: bigint; extra?: { tokenId: number; amount: bigint }; stake?: bigint; stableRpt?: bigint; solRpt?: bigint } = {}): Buffer {
  const d = Buffer.alloc(994);
  disc(d, HUBBLE_ACCOUNT.userMetadata);
  d[9] = o.status ?? 1;
  put(d, 18, METADATA); put(d, 50, o.owner ?? WALLET); put(d, 82, P.market);
  d.writeBigUInt64LE(o.inactiveSol ?? 0n, 146);
  d.writeBigUInt64LE(o.sol ?? 0n, 330); d.writeBigUInt64LE(o.ftt ?? 0n, 330 + 5 * 8); d.writeBigUInt64LE(o.msol ?? 0n, 330 + 6 * 8);
  if (o.extra) { d.writeBigUInt64LE(BigInt(o.extra.tokenId), 330 + 56); d.writeBigUInt64LE(o.extra.amount, 330 + 64); }
  d.writeBigUInt64LE(o.borrowed ?? 0n, 514); d.writeBigUInt64LE(o.stake ?? 0n, 522);
  u128(d, 530, o.solRpt ?? 0n); u128(d, 898, o.stableRpt ?? 0n);
  return d;
}
function market(o: { stableRpt?: bigint; solRpt?: bigint } = {}): Buffer {
  const d = Buffer.alloc(17464);
  disc(d, HUBBLE_ACCOUNT.borrowingMarketState);
  put(d, 112, USDH_MINT); put(d, 144, P.mintAuthority); u128(d, 8872, o.solRpt ?? 0n); u128(d, 9240, o.stableRpt ?? 0n);
  put(d, 9296, P.globalConfig); put(d, 9328, P.borrowingVaults);
  return d;
}
function globalConfig(o: { blockWithdraw?: boolean; blockPsm?: boolean; emergency?: boolean } = {}): Buffer {
  const d = Buffer.alloc(1188);
  disc(d, HUBBLE_ACCOUNT.globalConfig);
  d[138] = o.blockWithdraw ? 1 : 0; d[146] = o.blockPsm ? 1 : 0; d[147] = o.emergency ? 1 : 0;
  put(d, 213, P.scopePrices);
  return d;
}
function vaultTable(): Buffer {
  const d = Buffer.alloc(38416);
  disc(d, HUBBLE_ACCOUNT.borrowingVaults);
  put(d, 72, P.burningVault); put(d, 104, P.burningVaultAuthority);
  put(d, 216, P.solVault); put(d, 16216, WSOL_MINT);
  put(d, 216 + 6 * 32, P.msolVault); put(d, 16216 + 6 * 32, MSOL_MINT);
  put(d, 216 + 5 * 32, P.fttVault); put(d, 16216 + 5 * 32, FTT_MINT);
  put(d, 34376, P.collateralVaultsAuthority);
  return d;
}
function psmReserve(o: { deposited?: bigint; cap?: bigint; feeBps?: bigint; mintCap?: { capacity: bigint; current: bigint; start: bigint; interval: bigint } } = {}): Buffer {
  const d = Buffer.alloc(434);
  if (o.mintCap) { d.writeBigInt64LE(o.mintCap.capacity, 178); d.writeBigInt64LE(o.mintCap.current, 186); d.writeBigUInt64LE(o.mintCap.start, 194); d.writeBigUInt64LE(o.mintCap.interval, 202); }
  disc(d, HUBBLE_ACCOUNT.psmReserve);
  put(d, 17, P.market); d.writeBigUInt64LE(o.deposited ?? 1_054_298_975_643n, 49); d.writeBigUInt64LE(o.cap ?? 4_000_000_000_000n, 57);
  put(d, 74, USDC_MINT); put(d, 106, P.psmVault); d.writeBigUInt64LE(o.feeBps ?? 0n, 242); put(d, 258, P.psmTreasury);
  return d;
}
const tokenAccount = (mint: string, owner: string, amount: bigint) => { const d = Buffer.alloc(165); put(d, 0, mint); put(d, 32, owner); d.writeBigUInt64LE(amount, 64); return { data: Uint8Array.from(d) }; };
const mintAccount = (decimals: number): HubbleAccount => { const d = Buffer.alloc(82); d[44] = decimals; return { owner: TOKEN_PROGRAM, data: Uint8Array.from(d) }; };
const chain = (o: { meta?: Buffer; gc?: Buffer; psm?: Buffer; usdh?: bigint; usdc?: bigint; now?: number } = {}): HubbleChainRead => ({
  metadata: hub(o.meta ?? userMetadata({ borrowed: 100_000_000n, sol: 2_000_000_000n })), market: hub(market()), globalConfig: hub(o.gc ?? globalConfig()),
  borrowingVaults: hub(vaultTable()), psmReserve: hub(o.psm ?? psmReserve()), psmMarket: hub(market()), psmGlobalConfig: hub(o.gc ?? globalConfig()),
  usdhAccount: tokenAccount(USDH_MINT, WALLET, o.usdh ?? 0n), usdcAccount: tokenAccount(USDC_MINT, WALLET, o.usdc ?? 0n),
  mints: new Map([[WSOL_MINT, mintAccount(9)], [MSOL_MINT, mintAccount(9)], [FTT_MINT, mintAccount(6)]]),
  ...(o.now != null ? { nowUnixSec: o.now } : {}),
});
const request = (o: Partial<HubbleRequest> = {}): HubbleRequest => ({ actionId: "hubble:test", walletPublicKey: WALLET, metadata: METADATA, action: "close", ...o });

export async function runHubbleExitFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  /* HBX-1 — golden */
  const app = appExit();
  add("HBX-1: Hubble's own full exit (price, limit, create wSOL, sync, repay_loan, withdraw_collateral, close wSOL) passes the rules",
    reasonOf([v0(app)], expectation()) === "ok", reasonOf([v0(app)], expectation()));
  add("HBX-1: the repay and withdraw instructions encode byte for byte as the real transaction's (amount, collateral index 0)",
    Buffer.from(app[4].data).toString("hex") === REAL_REPAY_DATA && Buffer.from(app[5].data).toString("hex") === REAL_WITHDRAW_DATA
      && Buffer.from(app[4].data).subarray(0, 8).toString("hex") === HUBBLE_IX.repayLoan && Buffer.from(app[5].data).subarray(0, 8).toString("hex") === HUBBLE_IX.withdrawCollateral,
    `${Buffer.from(app[4].data).toString("hex")} ${Buffer.from(app[5].data).toString("hex")}`);
  add("HBX-1: the accounts are the IDL's, in order — repay 11 (owner signs; market, loan, USDH mint, the wallet's USDH, burning vault written), withdraw 11 (the vault to the wallet's own account)",
    app[4].keys.map((k) => k.pubkey.toBase58()).join() === [WALLET, P.market, P.globalConfig, P.borrowingVaults, METADATA, USDH_MINT, P.mintAuthority, ataOf(WALLET, USDH_MINT), P.burningVault, P.burningVaultAuthority, TOKEN_PROGRAM].join()
      && app[5].keys.map((k) => k.pubkey.toBase58()).join() === [WALLET, P.market, P.globalConfig, P.borrowingVaults, METADATA, P.solVault, P.collateralVaultsAuthority, ataOf(WALLET, WSOL_MINT), P.scopePrices, SYSTEM_PROGRAM, TOKEN_PROGRAM].join()
      && app[4].keys.filter((k) => k.isSigner).length === 1 && app[5].keys[0].isWritable && !app[4].keys[0].isWritable,
    "accounts");
  const closeE = expectation({ repayRaw: "190690500", psm: PSM("90690500"), collateral: [expectation().collateral[0], MSOL] });
  const ours = hubblePlanInstructions(closeE);
  add("HBX-1: our close (create USDH + wSOL + mSOL accounts, sync, psm_mint, repay, withdraw SOL + mSOL, unwrap) passes, one approval",
    reasonOf([v0(ours)], closeE) === "ok" && ours.filter((i) => i.programId.toBase58() === HUBBLE_PROGRAM_ID).length === 4, reasonOf([v0(ours)], closeE));
  const repayE = expectation({ action: "repay", repayRaw: "50000000", collateral: [] });
  const withdrawE = expectation({ action: "withdraw", repayRaw: null, collateral: [MSOL] });
  add("HBX-1: our repay alone and withdraw alone (a non-SOL token: no wrap, no unwrap) pass",
    reasonOf([v0(hubblePlanInstructions(repayE))], repayE) === "ok" && reasonOf([v0(hubblePlanInstructions(withdrawE))], withdrawE) === "ok"
      && reasonOf([v0(hubblePlanInstructions(expectation({ action: "repay", repayRaw: "5", psm: PSM("5"), collateral: [] })))], expectation({ action: "repay", repayRaw: "5", psm: PSM("5"), collateral: [] })) === "ok",
    `${reasonOf([v0(hubblePlanInstructions(repayE))], repayE)} / ${reasonOf([v0(hubblePlanInstructions(withdrawE))], withdrawE)}`);

  /* HBX-2 — tampered */
  const e0 = expectation();
  const [price, limit, create, sync, repay, withdraw, close] = app;
  const transfer = new TransactionInstruction({ programId: new PublicKey(SYSTEM_PROGRAM), data: Buffer.from([2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]), keys: [m(WALLET, true), m(OTHER)] });
  const memo = new TransactionInstruction({ programId: new PublicKey(MEMO), data: Buffer.from("hi"), keys: [] });
  const cases: Array<[string, TransactionInstruction[], HubbleExpectation, string, string?]> = [
    ["another owner on the repay (a second signer)", [price, limit, create, sync, edit(repay, { keys: swapKey(0, OTHER, true) }), withdraw, close], e0, "signer_mismatch"],
    ["another owner on the withdraw (not signing)", [price, limit, create, sync, repay, edit(withdraw, { keys: swapKey(0, OTHER, false) }), close], e0, "account_mismatch:withdraw"],
    ["collateral to someone else's account", [price, limit, create, sync, repay, edit(withdraw, { keys: swapKey(7, ataOf(OTHER, WSOL_MINT)) }), close], e0, "account_mismatch:withdraw"],
    ["collateral from another vault", [price, limit, create, sync, repay, edit(withdraw, { keys: swapKey(5, P.msolVault) }), close], e0, "account_mismatch:withdraw"],
    ["the repay paid from someone else's USDH account", [price, limit, create, sync, edit(repay, { keys: swapKey(7, ataOf(OTHER, USDH_MINT)) }), withdraw, close], e0, "account_mismatch:repay"],
    ["another loan", [price, limit, create, sync, edit(repay, { keys: swapKey(4, OTHER) }), withdraw, close], e0, "account_mismatch:repay"],
    ["an extra SOL transfer", [price, limit, create, sync, repay, withdraw, close, transfer], e0, "program_not_allowed"],
    ["an extra memo", [memo, price, limit, create, sync, repay, withdraw, close], e0, "program_not_allowed"],
    ["the repay sent to another program", [price, limit, create, sync, edit(repay, { programId: MEMO }), withdraw, close], e0, "program_not_allowed"],
    ["another Hubble instruction (borrow_stablecoin's code)", [price, limit, create, sync, edit(repay, { data: Buffer.concat([Buffer.from("deadbeefdeadbeef", "hex"), Buffer.alloc(8)]) }), withdraw, close], e0, "instruction_not_allowed"],
    ["psm_burn (USDH → USDC) instead of a repay", [price, limit, create, sync, edit(repay, { data: Buffer.concat([Buffer.from("1b850e60ca7256a2", "hex"), Buffer.alloc(8)]) }), withdraw, close], e0, "instruction_not_allowed"],
    ["a different repay amount", [price, limit, create, sync, hubbleRepayIx(e0, "116172311"), withdraw, close], e0, "amount_mismatch:repay"],
    ["a different withdraw amount", [price, limit, create, sync, repay, hubbleWithdrawIx(e0, { ...e0.collateral[0], raw: "1" }), close], e0, "amount_mismatch:withdraw"],
    ["another collateral index", [price, limit, create, sync, repay, edit(withdraw, { data: Buffer.concat([Buffer.from(withdraw.data).subarray(0, 16), Buffer.from([6])]) }), close], e0, "instruction_not_allowed:withdraw_not_expected"],
    ["the same token withdrawn twice", [price, limit, create, sync, repay, withdraw, withdraw, close], e0, "structure:withdraw_twice"],
    ["a token left in the loan", hubblePlanInstructions(expectation({ collateral: [e0.collateral[0]] })), expectation({ collateral: [e0.collateral[0], MSOL] }), "structure:withdraw_count"],
    ["the withdraw before the repay", [price, limit, create, sync, withdraw, repay, close], e0, "structure:order:repay"],
    ["no repay on a close", [price, limit, create, sync, withdraw, close], e0, "structure:repay_count"],
    ["SOL left wrapped", [price, limit, create, sync, repay, withdraw], e0, "structure:unwrap"],
    ["SOL unwrapped to someone else", [price, limit, create, sync, repay, withdraw, edit(close, { keys: swapKey(1, OTHER) })], e0, "account_mismatch:unwrap"],
    ["closing the wallet's USDH account", [price, limit, create, sync, repay, withdraw, edit(close, { keys: swapKey(0, ataOf(WALLET, USDH_MINT)) })], e0, "account_mismatch:unwrap"],
    ["a conversion nobody asked for", [price, limit, create, sync, hubblePsmMintIx(WALLET, PSM("1")), repay, withdraw, close], e0, "instruction_not_allowed:psm_not_expected"],
    ["a conversion out of someone else's USDC", [price, limit, create, sync, edit(hubblePsmMintIx(WALLET, PSM("1")), { keys: swapKey(9, ataOf(OTHER, USDC_MINT)) }), hubbleRepayIx(e0, REAL_REPAY), withdraw, close], { ...e0, psm: PSM("1") }, "account_mismatch:psm"],
    ["a conversion into someone else's USDH", [price, limit, create, sync, edit(hubblePsmMintIx(WALLET, PSM("1")), { keys: swapKey(5, ataOf(OTHER, USDH_MINT)) }), repay, withdraw, close], { ...e0, psm: PSM("1") }, "account_mismatch:psm"],
    ["a conversion of another amount", [price, limit, create, sync, hubblePsmMintIx(WALLET, PSM("2")), repay, withdraw, close], { ...e0, psm: PSM("1") }, "amount_mismatch:psm"],
    ["a token account created for someone else", [price, limit, edit(hubbleCreateAtaIx(WALLET, WSOL_MINT), { keys: (k) => { k[1] = m(ataOf(OTHER, WSOL_MINT)); k[2] = m(OTHER, false, false); return k; } }), sync, repay, withdraw, close], e0, "account_mismatch:ata"],
    ["a token account for a token the plan does not move", [price, limit, create, hubbleCreateAtaIx(WALLET, MSOL_MINT), sync, repay, withdraw, close], e0, "account_mismatch:ata_mint"],
    ["a fee above the cap", [hubbleComputePriceIx(100_000_000n), hubbleComputeLimitIx(1_400_000), create, sync, repay, withdraw, close], e0, "fee_too_high"],
    ["an expectation whose close has no collateral", hubblePlanInstructions(expectation({ collateral: [] })), expectation({ collateral: [] }), "bad_expectation:collateral_shape"],
    ["an expectation converting more than the repay needs", [price, limit, create, sync, hubblePsmMintIx(WALLET, PSM("200000000")), repay, withdraw, close], { ...e0, psm: PSM("200000000") }, "bad_expectation:psm_amount"],
    // Review finding 1 (2026-12-15): the stated fee is display only — a conversion is bounded by the repay at 1% whatever feeRaw says.
    ["an expectation whose stated fee hides a conversion of more than the repay (feeRaw = amountRaw)", [price, limit, create, sync, hubblePsmMintIx(WALLET, PSM("200000000", "200000000")), repay, withdraw, close], { ...e0, psm: PSM("200000000", "200000000") }, "bad_expectation:psm_amount"],
    ["an expectation converting just over the repay at a 1% fee", [price, limit, create, sync, hubblePsmMintIx(WALLET, PSM(String((hubblePsmUsdcInRaw(BigInt(REAL_REPAY), HUBBLE_MAX_PSM_FEE_BPS)?.usdcInRaw ?? 0n) + 1n), "2000000")), repay, withdraw, close], { ...e0, psm: PSM(String((hubblePsmUsdcInRaw(BigInt(REAL_REPAY), HUBBLE_MAX_PSM_FEE_BPS)?.usdcInRaw ?? 0n) + 1n), "2000000") }, "bad_expectation:psm_amount"],
    // Review finding 7 (2026-12-15): the remaining gaps.
    ["a token account created under Token-2022", [price, limit, edit(create, { keys: swapKey(5, TOKEN_2022) }), sync, repay, withdraw, close], e0, "account_mismatch:ata"],
    ["an expectation naming another PSM reserve", [price, limit, create, sync, hubblePsmMintIx(WALLET, { ...PSM("1"), reserve: OTHER }), repay, withdraw, close], { ...e0, psm: { ...PSM("1"), reserve: OTHER } }, "bad_expectation:psm_reserve"],
  ];
  for (const [label, ixs, e, want] of cases) {
    let got: string;
    try { got = reasonOf([v0(ixs)], e); } catch (err) { got = `threw:${(err as Error).message}`; }
    add(`HBX-2: refused — ${label}`, got === want || got.startsWith(`${want}:`), `${got} (want ${want})`);
  }
  // A second signer at the transaction level, a fee payer that is not the wallet, a legacy (not v0) transaction, two transactions.
  const twoSigners = v0([price, limit, edit(create, { keys: swapKey(0, OTHER, true) }), sync, repay, withdraw, close]);
  const otherPayer = v0(app, OTHER);
  const legacy = Buffer.from(new TransactionMessage({ payerKey: new PublicKey(WALLET), recentBlockhash: BLOCKHASH, instructions: app }).compileToLegacyMessage().serialize());
  const legacyB64 = Buffer.concat([Buffer.from([1]), Buffer.alloc(64), legacy]).toString("base64");
  add("HBX-2: refused — a second signer, another fee payer, a legacy transaction, two transactions",
    reasonOf([twoSigners], e0) === "signer_mismatch" && reasonOf([otherPayer], e0) === "signer_mismatch"
      && (() => { const r = verifyHubblePlan([legacyB64], e0); return !r.ok && (r.reason === "not_versioned" || r.reason === "undecodable"); })()
      && reasonOf([v0(app), v0(app)], e0) === "structure:transaction_count",
    `${reasonOf([twoSigners], e0)} ${reasonOf([otherPayer], e0)} ${JSON.stringify(verifyHubblePlan([legacyB64], e0))}`);

  // CloseAccount whose owner does not sign, and an account loaded through a lookup table — instruction by instruction
  // (in a compiled transaction the wallet, as fee payer, always signs), then a whole transaction with a lookup table.
  const decodedApp = decodeKaminoLendTransaction(b64(v0(app)));
  const appIxs = decodedApp.ok ? decodedApp.instructions : [];
  const unsignedClose = appIxs.map((ix, i) => (i === appIxs.length - 1 ? { ...ix, accounts: ix.accounts.map((a, j) => (j === 2 ? { ...a, signer: false } : a)) } : ix));
  const viaTable = appIxs.map((ix, i) => (i === 5 ? { ...ix, accounts: ix.accounts.map((a, j) => (j === 8 ? { ...a, address: null } : a)) } : ix));
  const why = (r: ReturnType<typeof verifyHubbleInstructions>) => (r.ok ? "ok" : `${r.reason}${r.detail ? `:${r.detail}` : ""}`);
  const table = new AddressLookupTableAccount({ key: new PublicKey(OTHER), state: { deactivationSlot: 18_446_744_073_709_551_615n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: [new PublicKey(P.scopePrices)] } });
  const withTable = new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(WALLET), recentBlockhash: BLOCKHASH, instructions: app }).compileToV0Message([table]));
  add("HBX-2: refused — CloseAccount without the owner signing, an instruction account resolved through a lookup table, a transaction using a lookup table",
    decodedApp.ok && why(verifyHubbleInstructions(appIxs, e0)) === "ok" && why(verifyHubbleInstructions(unsignedClose, e0)) === "account_mismatch:unwrap"
      && why(verifyHubbleInstructions(viaTable, e0)) === "lookup_table" && reasonOf([withTable], e0) === "lookup_table"
      && withTable.message.addressTableLookups.length === 1,
    `${why(verifyHubbleInstructions(unsignedClose, e0))} ${why(verifyHubbleInstructions(viaTable, e0))} ${reasonOf([withTable], e0)}`);

  /* HBX-3 — amounts */
  add("HBX-3: repay Max = debt + 0.1%, at least 0.01 USDH; nothing owed → 0",
    hubbleRepayMaxRaw(190_500_000n) === 190_690_500n && hubbleRepayMaxRaw(1_000_000n) === 1_010_000n && hubbleRepayMaxRaw(0n) === 0n && hubbleRepayMaxRaw(9_990_001n) === 10_000_001n,
    `${hubbleRepayMaxRaw(190_500_000n)} ${hubbleRepayMaxRaw(1_000_000n)}`);
  const open = { mintFeeBps: 0, capacityLeftRaw: 3_000_000_000_000n, blocked: false };
  const held = planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 999_000_000n, usdhHeldRaw: 500_000_000n, usdcHeldRaw: 0n, psm: open });
  const short = planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_100_000n, usdhHeldRaw: 30_000_000n, usdcHeldRaw: 80_000_000n, psm: open });
  add("HBX-3: USDH held pays first and an over-ask is cut to debt + buffer; a shortfall comes from USDC 1:1 (no fee today)",
    held.ok && held.repayRaw === 100_100_000n && held.fromUsdhRaw === 100_100_000n && held.usdcInRaw === 0n
      && short.ok && short.repayRaw === 100_100_000n && short.fromUsdhRaw === 30_000_000n && short.convertRaw === 70_100_000n && short.usdcInRaw === 70_100_000n && short.psmFeeRaw === 0n,
    JSON.stringify({ held, short }, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  const fee = hubblePsmUsdcInRaw(1_000_000n, 50);
  add("HBX-3: a PSM fee is paid in USDC on top, rounded against us (50 bps: 1.005027 USDC for 1 USDH); a fee of 100% or more is no conversion",
    fee?.usdcInRaw === 1_005_027n && fee.feeRaw === 5_027n && hubblePsmUsdcInRaw(1n, 10_000) === null && hubblePsmUsdcInRaw(5n, 0)?.usdcInRaw === 5n, JSON.stringify(fee, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  const refusals = [
    planHubbleRepay({ debtRaw: 0n, amountRaw: 1n, usdhHeldRaw: 9n, usdcHeldRaw: 9n, psm: open }),
    planHubbleRepay({ debtRaw: 5n, amountRaw: 0n, usdhHeldRaw: 9n, usdcHeldRaw: 9n, psm: open }),
    planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 40_000_000n, usdcHeldRaw: 50_000_000n, psm: open }),
    planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 40_000_000n, usdcHeldRaw: 90_000_000n, psm: { ...open, blocked: true } }),
    planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 40_000_000n, usdcHeldRaw: 90_000_000n, psm: { ...open, capacityLeftRaw: 1_000n } }),
    planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 0n, usdcHeldRaw: 100_000_000n, psm: { ...open, mintFeeBps: 50 } }),
  ].map((r) => (r.ok ? "ok" : r.reason));
  add("HBX-3: refused — nothing owed, no amount, not enough USDH + USDC, the PSM switched off, the PSM full, the fee leaving USDC short",
    refusals.join() === "nothing_owed,invalid_amount,not_enough_funds,conversion_unavailable,conversion_capacity,not_enough_funds", refusals.join());
  const screen = planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 0n, usdcHeldRaw: 100_000_000n, psm: "unknown" });
  add("HBX-3: a screen that has not asked the server yet assumes the PSM is open with no fee (the server re-checks)",
    screen.ok && screen.usdcInRaw === 100_000_000n, JSON.stringify(screen, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  const ws = [
    hubbleWithdrawState({ debtRaw: "1", collateral: [{ index: 0, mint: WSOL_MINT, raw: "5", decimals: 9, symbol: "SOL" }] }),
    hubbleWithdrawState({ debtRaw: "0", collateral: [{ index: 0, mint: WSOL_MINT, raw: "5", decimals: 9, symbol: "SOL" }] }),
    hubbleWithdrawState({ debtRaw: "0", collateral: [] }),
    hubbleWithdrawState({ debtRaw: "garbage", collateral: [{ index: 0, mint: WSOL_MINT, raw: "5", decimals: 9, symbol: "SOL" }] }),
  ].map((s) => (s.allowed ? "allowed" : s.reason));
  add("HBX-3: Withdraw (everything) only when nothing is owed — greyed \"has_debt\" while any debt is left; nothing held → no_collateral; an unreadable debt counts as debt",
    ws.join() === "has_debt,allowed,no_collateral,has_debt", ws.join());

  const fee101 = planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 0n, usdcHeldRaw: 999_000_000n, psm: { ...open, mintFeeBps: HUBBLE_MAX_PSM_FEE_BPS + 1 } });
  const fee100 = planHubbleRepay({ debtRaw: 100_000_000n, amountRaw: 100_000_000n, usdhHeldRaw: 0n, usdcHeldRaw: 999_000_000n, psm: { ...open, mintFeeBps: HUBBLE_MAX_PSM_FEE_BPS } });
  add("HBX-3: a PSM fee above 1% (HUBBLE_MAX_PSM_FEE_BPS) is no conversion; exactly 1% still converts, inside the rules' bound",
    !fee101.ok && fee101.reason === "conversion_unavailable" && fee100.ok && fee100.usdcInRaw === hubblePsmUsdcInRaw(100_000_000n, HUBBLE_MAX_PSM_FEE_BPS)?.usdcInRaw,
    JSON.stringify([fee101, fee100], (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  // Review finding 2 (2026-12-15): ignorable dust stays in the loan on Withdraw / Close.
  const dustTable = Object.entries(HUBBLE_IGNORABLE_DUST).every(([mint, whole]) => HUBBLE_WITHDRAW_DUST_RAW[mint] === BigInt(Math.round(whole * 1e6)))
    && Object.keys(HUBBLE_WITHDRAW_DUST_RAW).length === Object.keys(HUBBLE_IGNORABLE_DUST).length;
  const sol5 = { index: 0, mint: WSOL_MINT, raw: "5", decimals: 9, symbol: "SOL" };
  const fttDust = { index: 5, mint: FTT_MINT, raw: "12800", decimals: 6, symbol: "FTT" }; // 0.0128 FTT
  add("HBX-3: ignorable dust (FTT / SRM / Sollet BTC under the reader's thresholds, the same table at 6 decimals) is left out of Withdraw / Close; above it, or an unknown mint, is taken",
    dustTable && hubbleIsCollateralDust(FTT_MINT, 49_999n) && !hubbleIsCollateralDust(FTT_MINT, 50_000n) && !hubbleIsCollateralDust(null, 1n) && !hubbleIsCollateralDust(MSOL_MINT, 1n)
      && hubbleWithdrawableCollateral([sol5, fttDust]).map((c) => c.index).join() === "0"
      && hubbleWithdrawState({ debtRaw: "0", collateral: [fttDust] }).allowed === false
      && (hubbleWithdrawState({ debtRaw: "0", collateral: [fttDust] }) as { reason: string }).reason === "no_collateral",
    String(dustTable));

  /* HBX-4 — chain read */
  const totals = hubbleLoanRawTotals({
    status: 1, borrowedStablecoin: 100_000_000n, userStake: 1_000_000n, userStablecoinRewardPerToken: 7n, marketStablecoinRewardPerToken: 7n + 3_000_000_000_000_001n,
    deposited: [2_000_000_000n, 0n, 0n, 0n, 0n, 0n, 0n], inactive: [1n, 0n, 0n, 0n, 0n, 0n, 5n], extras: [{ tokenId: 8, amount: 9n }],
    userCollateralRewardPerToken: [0n, 0n, 0n, 0n, 0n, 0n, 0n], marketCollateralRewardPerToken: [500_000_000_000_999n, 0n, 0n, 0n, 0n, 0n, 0n],
  });
  const inactiveLoan = hubbleLoanRawTotals({
    status: 2, borrowedStablecoin: 10n, userStake: 1_000_000n, userStablecoinRewardPerToken: 0n, marketStablecoinRewardPerToken: 9_000_000_000_000_000n,
    deposited: [1n, 0n, 0n, 0n, 0n, 0n, 0n], inactive: [0n, 0n, 0n, 0n, 0n, 0n, 0n], extras: [], userCollateralRewardPerToken: [0n, 0n, 0n, 0n, 0n, 0n, 0n], marketCollateralRewardPerToken: [9n ** 18n, 0n, 0n, 0n, 0n, 0n, 0n],
  });
  add("HBX-4: debt = borrowed + pending (rounded up); collateral = deposited + inactive + pending (rounded down), by index; an inactive loan has no pending",
    totals.debtRaw === 103_000_001n && JSON.stringify(totals.collateral.map((c) => [c.index, c.raw.toString()])) === JSON.stringify([[0, "2000500001"], [6, "5"], [8, "9"]])
      && inactiveLoan.debtRaw === 10n && inactiveLoan.collateral.length === 1 && inactiveLoan.collateral[0].raw === 1n,
    JSON.stringify({ d: totals.debtRaw.toString(), c: totals.collateral.map((c) => [c.index, c.raw.toString()]) }));
  const parityInputs: Array<Parameters<typeof hubbleLoanRawTotals>[0]> = [
    { status: 1, borrowedStablecoin: 100_000_000n, userStake: 1_000_000n, userStablecoinRewardPerToken: 7n, marketStablecoinRewardPerToken: 7n + 3_000_000_000_000_001n,
      deposited: [2_000_000_000n, 0n, 0n, 0n, 0n, 0n, 0n], inactive: [1n, 0n, 0n, 0n, 0n, 0n, 5n], extras: [{ tokenId: 8, amount: 9n }],
      userCollateralRewardPerToken: [0n, 0n, 0n, 0n, 0n, 0n, 0n], marketCollateralRewardPerToken: [500_000_000_000_999n, 0n, 0n, 0n, 0n, 0n, 0n] },
    { status: 1, borrowedStablecoin: 0n, userStake: 0n, userStablecoinRewardPerToken: 9n, marketStablecoinRewardPerToken: 1n,
      deposited: [0n, 0n, 0n, 0n, 0n, 0n, 0n], inactive: [0n, 3n, 0n, 0n, 0n, 7n, 0n], extras: [{ tokenId: 27, amount: 4n }, { tokenId: 27, amount: 1n }],
      userCollateralRewardPerToken: [5n, 0n, 0n, 0n, 0n, 0n, 0n], marketCollateralRewardPerToken: [1n, 0n, 0n, 0n, 0n, 0n, 0n] },
    { status: 2, borrowedStablecoin: 10n, userStake: 1_000_000n, userStablecoinRewardPerToken: 0n, marketStablecoinRewardPerToken: 9_000_000_000_000_000n,
      deposited: [1n, 0n, 0n, 0n, 0n, 0n, 0n], inactive: [0n, 0n, 0n, 0n, 0n, 0n, 0n], extras: [], userCollateralRewardPerToken: [0n, 0n, 0n, 0n, 0n, 0n, 0n], marketCollateralRewardPerToken: [9n ** 18n, 0n, 0n, 0n, 0n, 0n, 0n] },
  ];
  const big = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);
  add("HBX-4: the server's copy of the loan math equals the reader's (it stays out of the SDK so the server bundle does not load it)",
    parityInputs.every((i) => JSON.stringify(hubbleServerLoanTotals(i), big) === JSON.stringify(hubbleLoanRawTotals(i), big)), "parity");
  const planned = planHubbleExpectation(request(), chain({ meta: userMetadata({ borrowed: 100_000_000n, sol: 2_000_000_000n, msol: 1_500_000_000n }), usdh: 40_000_000n, usdc: 200_000_000n }));
  const pe = planned.ok ? planned.expectation : null;
  add("HBX-4: a close, from the chain — every address from the accounts that name it, collateral by index (SOL 0, mSOL 6), the whole debt + buffer, the shortfall via the PSM",
    pe != null && pe.market === P.market && pe.globalConfig === P.globalConfig && pe.borrowingVaults === P.borrowingVaults && pe.scopePrices === P.scopePrices
      && pe.burningVault === P.burningVault && pe.collateralVaultsAuthority === P.collateralVaultsAuthority && pe.stablecoinMintAuthority === P.mintAuthority
      && JSON.stringify(pe.collateral) === JSON.stringify([{ index: 0, mint: WSOL_MINT, vault: P.solVault, decimals: 9, raw: "2000000000" }, { index: 6, mint: MSOL_MINT, vault: P.msolVault, decimals: 9, raw: "1500000000" }])
      && pe.repayRaw === "100100000" && pe.psm?.amountRaw === "60100000" && pe.psm.reserve === hubblePsmReserveAddress() && pe.psm.vault === P.psmVault && pe.psm.treasuryVaultOtherStable === P.psmTreasury
      && reasonOf([compileHubbleTransaction(pe, BLOCKHASH) as VersionedTransaction], pe) === "ok",
    JSON.stringify(planned.ok ? { repay: pe?.repayRaw, psm: pe?.psm?.amountRaw } : planned));
  const outcome = (r: ReturnType<typeof planHubbleExpectation>) => (r.ok ? `ok:${r.expectation.repayRaw}:${r.expectation.psm?.amountRaw ?? "-"}:${r.expectation.collateral.length}` : r.error);
  const chainCases: Array<[string, HubbleRequest, HubbleChainRead, string]> = [
    ["another wallet's loan", request(), chain({ meta: userMetadata({ owner: OTHER, borrowed: 1n, sol: 1n }) }), "no_position"],
    ["no loan account", request(), { ...chain(), metadata: null }, "no_position"],
    ["an account that is not a loan", request(), { ...chain(), metadata: { owner: HUBBLE_PROGRAM_ID, data: Uint8Array.from(globalConfig()) } }, "invalid_position"],
    ["an account owned by another program", request(), { ...chain(), metadata: { owner: TOKEN_PROGRAM, data: Uint8Array.from(userMetadata({ borrowed: 1n, sol: 1n })) } }, "invalid_position"],
    ["withdraw while in debt", request({ action: "withdraw" }), chain(), "has_debt"],
    ["withdraw with no debt (SOL only)", request({ action: "withdraw" }), chain({ meta: userMetadata({ sol: 5n }) }), "ok:null:-:1"],
    ["close with nothing owed", request(), chain({ meta: userMetadata({ sol: 5n }) }), "no_debt"],
    ["repay, USDH held covers it", request({ action: "repay", amountRaw: "50000000" }), chain({ usdh: 60_000_000n }), "ok:50000000:-:0"],
    ["repay above debt + buffer is cut down", request({ action: "repay", amountRaw: "999000000" }), chain({ usdh: 999_000_000n }), "ok:100100000:-:0"],
    ["repay without enough USDH + USDC", request({ action: "repay", amountRaw: "100000000" }), chain({ usdh: 10n, usdc: 10n }), "not_enough_funds"],
    ["repay needing a conversion while the PSM is off", request({ action: "repay", amountRaw: "100000000" }), chain({ usdc: 200_000_000n, gc: globalConfig({ blockPsm: true }) }), "conversion_unavailable"],
    ["repay needing more room than the PSM has", request({ action: "repay", amountRaw: "100000000" }), chain({ usdc: 200_000_000n, psm: psmReserve({ deposited: 4_000_000_000_000n }) }), "conversion_capacity"],
    ["close whose funds cover the debt but not the buffer", request(), chain({ usdh: 100_000_000n }), "not_enough_funds"],
    ["Hubble in emergency mode", request(), chain({ usdh: 999_000_000n, gc: globalConfig({ emergency: true }) }), "paused"],
    ["withdrawals blocked", request({ action: "withdraw" }), chain({ meta: userMetadata({ sol: 5n }), gc: globalConfig({ blockWithdraw: true }) }), "paused"],
    ["withdraw, SOL plus FTT dust (0.0128): the dust stays in the loan", request({ action: "withdraw" }), chain({ meta: userMetadata({ sol: 5n, ftt: 12_800n }) }), "ok:null:-:1"],
    ["withdraw, SOL plus FTT above the dust threshold: both come out", request({ action: "withdraw" }), chain({ meta: userMetadata({ sol: 5n, ftt: 60_000n }) }), "ok:null:-:2"],
    ["withdraw, only FTT dust", request({ action: "withdraw" }), chain({ meta: userMetadata({ ftt: 12_800n }) }), "no_collateral"],
    ["close, SOL plus FTT dust: repay all, SOL out, the dust stays", request(), chain({ meta: userMetadata({ borrowed: 100_000_000n, sol: 2_000_000_000n, ftt: 12_800n }), usdh: 999_000_000n }), "ok:100100000:-:1"],
    ["repay needing more than the PSM may still mint this interval", request({ action: "repay", amountRaw: "100000000" }), chain({ usdc: 200_000_000n, now: 1_000_000, psm: psmReserve({ mintCap: { capacity: 50_000_000n, current: 0n, start: 999_000n, interval: 28_800n } }) }), "conversion_capacity"],
    ["repay with the PSM's mint cap full in an interval that has ended", request({ action: "repay", amountRaw: "100000000" }), chain({ usdc: 200_000_000n, now: 1_000_000, psm: psmReserve({ mintCap: { capacity: 500_000_000n, current: 500_000_000n, start: 900_000n, interval: 28_800n } }) }), "ok:100000000:100000000:0"],
    ["a collateral mint the chain cannot show", request({ action: "withdraw" }), { ...chain({ meta: userMetadata({ sol: 5n }) }), mints: new Map() }, "unavailable"],
  ];
  for (const [label, req, read, want] of chainCases) {
    const got = outcome(planHubbleExpectation(req, read));
    add(`HBX-4: ${label} → ${want}`, got === want, got);
  }

  const capBuf = (capacity: bigint, current: bigint, start: bigint, interval: bigint) => Uint8Array.from(psmReserve({ mintCap: { capacity, current, start, interval } }));
  const caps = [
    hubblePsmUsdhCapLeft(capBuf(1_000_000_000_000n, -79_219_635n, 1_796_424_337n, 28_800n), 1_796_424_337 + 100), // live 2026-12-15 shape, mid-interval
    hubblePsmUsdhCapLeft(capBuf(1_000_000_000_000n, 900_000_000_000n, 1_796_424_337n, 28_800n), 1_796_424_337 + 28_800), // interval over → full again
    hubblePsmUsdhCapLeft(capBuf(1_000_000_000_000n, 900_000_000_000n, 1_796_424_337n, 28_800n)), // no clock → the current total stands
    hubblePsmUsdhCapLeft(capBuf(0n, 0n, 0n, 0n), 5), // no cap set
  ].map((x) => (x == null ? "none" : x.toString()));
  add("HBX-4: the PSM's per-interval USDH mint cap (withdrawalCapUsdh, offset 178) — left this interval; an ended interval starts at 0; no clock keeps the total; unset → no cap",
    caps.join() === "1000079219635,1000000000000,100000000000,none", caps.join());

  /* HBX-5 — handler */
  const okExpectation = expectation({ walletPublicKey: WALLET, metadata: METADATA, repayRaw: "100100000", collateral: [{ index: 0, mint: WSOL_MINT, vault: P.solVault, decimals: 9, raw: "2000000000" }] });
  const okTx = compileHubbleTransaction(okExpectation, BLOCKHASH) as VersionedTransaction;
  const sim = (o: Partial<HubbleSimulationEffect> & { usdh?: bigint; usdc?: bigint } = {}) => async (): Promise<HubbleSimulationEffect> => ({
    ok: o.ok ?? true, ...(o.programError ? { programError: true } : {}), lamportsDelta: o.lamportsDelta ?? 1_999_987_000n, debtAfterRaw: "debtAfterRaw" in o ? (o.debtAfterRaw as bigint | null) : 0n,
    tokenDelta: o.tokenDelta ?? new Map([[USDH_MINT, o.usdh ?? -100_050_000n], [USDC_MINT, o.usdc ?? 0n]]),
  });
  const ON = (k: string) => (k === HUBBLE_EXECUTION_ENABLED_KEY ? "true" : undefined);
  const h = (o: Partial<HubbleDeps> = {}) => createHubbleHandler({
    env: ON, build: async () => ({ ok: true, expectation: okExpectation, transaction: okTx, debtRaw: 100_000_000n }), simulate: sim(), now: () => 1_000_000, planId: () => "p1", ...o,
  });
  const body = { actionId: "hubble-close:x", walletPublicKey: WALLET, metadata: METADATA, action: "close" };
  const r = (handler: ReturnType<typeof createHubbleHandler>, b: unknown, method = "POST") => handler({ method, body: b });
  for (const v of [undefined, "TRUE", "1", "yes", " true"]) {
    const off = await r(h({ env: (k) => (k === HUBBLE_EXECUTION_ENABLED_KEY ? v : undefined) }), { nonsense: true });
    add(`HBX-5: off unless HUBBLE_EXECUTION_ENABLED is exactly "true" (${JSON.stringify(v)}) — 503 execution_disabled before validation`, off.status === 503 && off.body.error === "execution_disabled" as never, JSON.stringify(off));
  }
  const bad: Array<[string, unknown, string]> = [
    ["the caller names the market", { ...body, market: P.market }, "destination_not_selectable"],
    ["the caller names where collateral goes", { ...body, collateralTo: ataOf(OTHER, WSOL_MINT) }, "destination_not_selectable"],
    ["the caller names a token account", { ...body, tokenAccount: "x" }, "destination_not_selectable"],
    ["the caller names the PSM", { ...body, psmReserve: "x" }, "destination_not_selectable"],
    ["an RPC URL", { ...body, rpcUrl: "https://x" }, "arbitrary_url_not_allowed"],
    ["a private key", { ...body, secretKey: "x" }, "credential_in_request"],
    ["an unknown action", { ...body, action: "borrow" }, "invalid_kind"],
    ["a deposit", { ...body, action: "deposit" }, "invalid_kind"],
    ["no loan", { ...body, metadata: "nope" }, "invalid_position"],
    ["repay without an amount", { ...body, action: "repay" }, "invalid_amount"],
    ["repay of 0", { ...body, action: "repay", amountRaw: "0" }, "invalid_amount"],
    ["repay of a decimal", { ...body, action: "repay", amountRaw: "1.5" }, "invalid_amount"],
    ["repay above u64", { ...body, action: "repay", amountRaw: "18446744073709551616" }, "invalid_amount"],
    ["a withdraw that names an amount", { ...body, action: "withdraw", amountRaw: "5" }, "invalid_amount"],
    ["no wallet", { ...body, walletPublicKey: "nope" }, "invalid_wallet"],
    ["no action id", { ...body, actionId: "" }, "invalid_action"],
  ];
  for (const [label, b, want] of bad) {
    const x = await r(h(), b);
    add(`HBX-5: 400 ${want} — ${label}`, x.status === 400 && x.body.error === want as never, JSON.stringify(x));
  }
  const get = await r(h(), body, "GET");
  add("HBX-5: GET → 405", get.status === 405, JSON.stringify(get));
  for (const err of ["no_position", "has_debt", "no_debt", "not_enough_funds", "conversion_unavailable", "conversion_capacity", "paused", "too_many_tokens"] as const) {
    const x = await r(h({ build: async () => ({ ok: false, error: err }) }), body);
    add(`HBX-5: the builder's ${err} → 422 ${err}`, x.status === 422 && x.body.error === err as never, JSON.stringify(x));
  }
  const inv = await r(h({ build: async () => ({ ok: false, error: "invalid_position" }) }), body);
  const una = await r(h({ build: async () => ({ ok: false, error: "unavailable" }) }), body);
  const noRpc = await r(h({ build: null }), body);
  add("HBX-5: not a loan → 400 invalid_position; the builder unavailable or no RPC → 503 unavailable",
    inv.status === 400 && una.status === 503 && noRpc.status === 503 && noRpc.body.error === "unavailable" as never, `${inv.status} ${una.status} ${noRpc.status}`);
  const plan = await r(h(), body);
  add("HBX-5: a plan — the one transaction as built, what repays (and what it cost), what comes back, the fee, 25 s to approve",
    plan.status === 200 && plan.body.transactions.length === 1 && plan.body.transactions[0] === b64(okTx) && plan.body.action === "close"
      && plan.body.repay?.amountRaw === "100100000" && plan.body.repay.debtRaw === "100000000" && plan.body.repay.debtAfterRaw === "0" && plan.body.repay.usdhSpentRaw === "100050000" && plan.body.repay.usdcSpentRaw === "0"
      && JSON.stringify(plan.body.receive) === JSON.stringify([{ index: 0, mint: WSOL_MINT, raw: "2000000000", decimals: 9, priceUsd: null }])
      && Date.parse(plan.body.expiresAt) - 1_000_000 === HUBBLE_PLAN_TTL_MS && plan.body.planId === "p1",
    JSON.stringify(plan.status === 200 ? { ...plan.body, transactions: plan.body.transactions.length, expectation: "…" } : plan));
  const guards: Array<[string, Partial<HubbleDeps>]> = [
    ["USDH leaves beyond the repay", { simulate: sim({ usdh: -100_100_001n }) }],
    ["USDC leaves with no conversion", { simulate: sim({ usdc: -1n }) }],
    ["SOL collateral does not arrive", { simulate: sim({ lamportsDelta: -10_000n }) }],
    ["the loan still owes after a close", { simulate: sim({ debtAfterRaw: 5n }) }],
    ["the loan cannot be read after a close", { simulate: sim({ debtAfterRaw: null }) }],
    ["the simulation fails", { simulate: sim({ ok: false }) }],
    ["the builder answers for another loan", { build: async () => ({ ok: true, expectation: { ...okExpectation, metadata: OTHER }, transaction: okTx, debtRaw: 100_000_000n }) }],
    ["the builder answers for another action", { build: async () => ({ ok: true, expectation: { ...okExpectation, action: "repay", collateral: [] }, transaction: okTx, debtRaw: 100_000_000n }) }],
    ["the builder repays more than debt + buffer", { build: async () => ({ ok: true, expectation: okExpectation, transaction: okTx, debtRaw: 1_000n }) }],
    ["the built transaction breaks the rules", { build: async () => ({ ok: true, expectation: okExpectation, transaction: v0([...hubblePlanInstructions(okExpectation), new TransactionInstruction({ programId: new PublicKey(MEMO), data: Buffer.from("x"), keys: [] })]), debtRaw: 100_000_000n }) }],
  ];
  for (const [label, o] of guards) {
    const x = await r(h(o), body);
    add(`HBX-5: no plan when ${label}`, x.status === 503 && x.body.error === "unavailable" as never, JSON.stringify(x.status === 200 ? "200" : x));
  }
  const refusedSim = await r(h({ simulate: sim({ ok: false, programError: true }) }), body);
  add("HBX-5: the program refusing it in simulation (e.g. a token Hubble can't price) → 422 simulation_failed; an RPC that couldn't simulate stays 503",
    refusedSim.status === 422 && refusedSim.body.error === "simulation_failed" as never, JSON.stringify(refusedSim));
  const msolE = expectation({ action: "withdraw", repayRaw: null, collateral: [MSOL] });
  const msolTx = compileHubbleTransaction(msolE, BLOCKHASH) as VersionedTransaction;
  const wd = (delta: bigint) => r(h({ build: async () => ({ ok: true, expectation: msolE, transaction: msolTx, debtRaw: 0n }), simulate: sim({ lamportsDelta: -2_050_000n, tokenDelta: new Map([[USDH_MINT, 0n], [USDC_MINT, 0n], [MSOL_MINT, delta]]) }) }), { ...body, action: "withdraw" });
  const wdOk = await wd(2_500_000_000n);
  const wdShort = await wd(2_499_999_999n);
  add("HBX-5: a withdraw — a token must arrive whole (one unit short → no plan); the new account's deposit and the fee may leave",
    wdOk.status === 200 && wdOk.body.repay === null && wdShort.status === 503, `${wdOk.status} ${wdShort.status}`);
  const repayReq = { ...body, action: "repay", amountRaw: "50000000" };
  const over = await r(h({ build: async () => ({ ok: true, expectation: expectation({ action: "repay", repayRaw: "60000000", collateral: [] }), transaction: compileHubbleTransaction(expectation({ action: "repay", repayRaw: "60000000", collateral: [] }), BLOCKHASH) as VersionedTransaction, debtRaw: 100_000_000n }) }), repayReq);
  add("HBX-5: a repay never carries more than was asked", over.status === 503, JSON.stringify(over.status));

  /* HBX-6 — wiring */
  const server = readFileSync(join(process.cwd(), "src/server/swapExecution/executionServer.ts"), "utf8");
  const vite = readFileSync(join(process.cwd(), "vite.config.ts"), "utf8");
  add("HBX-6: the local execute server mounts POST /api/hubble-execute (its own handler and switch); the dev proxy forwards it",
    server.includes('req.url?.startsWith("/api/hubble-execute")') && server.includes("createHubbleHandlerFromEnv(env") && server.includes("!isHubble &&")
      && server.includes('isHubble ? await hubbleHandler({ method: "POST", body })') && vite.includes('"/api/hubble-execute"'), "mounted");
  const shared = ["hubbleVerification.ts", "hubbleInstructions.ts"].map((f) => readFileSync(join(process.cwd(), "src/suggestions/hubbleExecution", f), "utf8"));
  add("HBX-6: the shared rules import Buffer explicitly (production has no global Buffer); the switch key is HUBBLE_EXECUTION_ENABLED",
    shared.every((s) => s.includes('import { Buffer } from "buffer"')) && HUBBLE_EXECUTION_ENABLED_KEY === "HUBBLE_EXECUTION_ENABLED", "buffer");

  /* HBX-7 — the row's identity */
  const identity = { metadata: METADATA, market: P.market, debtRaw: "190500000", collateral: [{ index: 0, mint: WSOL_MINT, raw: "2000000000", decimals: 9, symbol: "SOL" }] };
  const debtRow = hubbleLoanToPosition({ id: "hubble-loan-x", debtUsdh: 190.5, base: { sol: 2 }, extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500, loan: identity });
  const collRow = hubbleLoanToPosition({ id: "hubble-loan-y", debtUsdh: 0, base: { sol: 2 }, extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500, loan: { ...identity, debtRaw: "0" } });
  const plain = hubbleLoanToPosition({ id: "hubble-loan-z", debtUsdh: 1, base: { sol: 2 }, extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500 });
  const reader = readFileSync(join(process.cwd(), "src/wallet/hubble.ts"), "utf8");
  add("HBX-7: a loan row and a collateral row carry hubbleLoan (loan account, market, raw debt, raw collateral by index); legs unchanged; none without it",
    JSON.stringify(debtRow?.hubbleLoan) === JSON.stringify(identity) && collRow?.hubbleLoan?.debtRaw === "0" && plain != null && !("hubbleLoan" in plain)
      && debtRow?.legs?.length === 2 && reader.includes("const loanIdentity = hubbleLoanIdentityOf(meta, market);"),
    JSON.stringify(debtRow?.hubbleLoan));

  /* HBX-8 — the exit card */
  hubbleExitCardChecks(add);
  return checks;
}

/* ---- HBX-8 / HBX-9: the exit card ---- */
const exitsFor = (positions: WalletPosition[]) =>
  deriveHubbleExitSuggestions(inputsFor({ safetyBuffer: bufferFixture(5000, 1000, 3), allocation: allocationFixture(15000, 62, 2), positions: [solPosition(5), ...positions] }), FIXTURE_GENERATED_AT);
const stable = (id: string, mint: string, raw: string, over: Record<string, unknown> = {}): WalletPosition =>
  ({ id, source: "wallet", type: "token", symbol: id, mint, amount: raw, uiAmount: Number(raw) / 1e6, decimals: 6, detection: "direct_wallet_balance", priceUsd: 1, valueUsd: Number(raw) / 1e6, ...over }) as unknown as WalletPosition;

function hubbleExitCardChecks(add: (name: string, pass: boolean, detail: string) => void): void {
  const root = join(process.cwd(), "src");
  const read = (f: string) => readFileSync(join(root, f), "utf8");
  const [LOAN, COLL] = HUBBLE_WALKTHROUGH_ROWS;
  const withRow = (row: WalletPosition, over: Record<string, unknown>): WalletPosition => ({ ...row, ...over }) as WalletPosition;

  add("HBX-8: the decision allows it — an exit card per loan ending in close or withdraw all, Safety review 4.05 / Not passed, Smith AI suggests the exit only; Hubble reviewed, not passed",
    /* AMENDED 2026-12-15 (Ashot: "show 4.05, wording approved"): was safetyFact === "not_reviewed" && vetting === "not_assessed". */
    HUBBLE_DECISION.exitCard.enabled === true && HUBBLE_DECISION.exitCard.perLoan === true && HUBBLE_DECISION.exitCard.endsIn.join(",") === "close_loan,withdraw_all"
      && HUBBLE_DECISION.exitCard.safetyFact === "score_not_passed" && HUBBLE_DECISION.vetting === HUBBLE_RUBRIC_V1_ASSESSMENT_ID
      && HUBBLE_ASSESSMENT_OUTCOME.result === "not_passed" && read("suggestions/hubbleExitSuggestion.ts").includes("ONE PER LOAN"),
    JSON.stringify(HUBBLE_DECISION.exitCard));

  const both = exitsFor([LOAN, COLL]);
  const close = both[0], wd = both[1];
  add("HBX-8: one card per loan — the loan with debt closes, the repaid loan withdraws all; ids by loan account",
    both.length === 2 && close?.reviewDetails?.hubbleExit?.action === "close" && wd?.reviewDetails?.hubbleExit?.action === "withdraw"
      && close.id === hubbleExitSuggestionId(LOAN.hubbleLoan!.metadata) && wd.id === hubbleExitSuggestionId(COLL.hubbleLoan!.metadata)
      && both.every((x) => x.category === "hubble_exit" && x.reason_codes.join() === "hubble_not_passed_vetting" /* AMENDED 2026-12-15: was "hubble_not_reviewed" */), both.map((x) => x.id).join(","));

  const [cc, wc] = toSuggestionCards(both);
  add("HBX-8: the close card — why (the loan's live rate) and what comes back; the Hubble logo",
    cc.title === "Close your Hubble loan"
      && cc.description === "Your Hubble loan costs 15% a year. Repay the 190.50 USDH you owe and get your 3 SOL + 1 mSOL back, in one transaction."
      && cc.impact_text === "Repay 190.50 USDH, get back 3 SOL + 1 mSOL" && cc.type === "exit_hubble_loan" && cc.iconProtocolId === "hubble",
    JSON.stringify({ t: cc.title, d: cc.description, i: cc.impact_text, ty: cc.type, ic: cc.iconProtocolId }));
  add("HBX-8: the collateral-only card — withdraw all, named after the collateral",
    wc.title === "Withdraw your SOL from Hubble"
      && wc.description === "Nothing is owed on this Hubble loan, but your 2.5 SOL is still deposited there, earning nothing. Withdraw all of it back to your wallet in one transaction."
      && wc.impact_text === "Withdraw 2.5 SOL",
    JSON.stringify({ t: wc.title, d: wc.description, i: wc.impact_text }));
  const facts = (x: typeof close) => (x.reviewDetails?.metrics ?? []).map((m) => `${m.label}=${m.value}${m.subValue ? `(${m.subValue})` : ""}`).join("|");
  add("HBX-8: its review — Debt (with the rate), Collateral (with $), Safety review 4.05 / 10 · Not passed (the approved tooltip); no Debt fact on a repaid loan",
    /* AMENDED 2026-12-15 (Ashot: "show 4.05, wording approved"): was "Safety review=Not reviewed" with no score. */
    facts(close) === "Debt=190.50 USDH(15% a year)|Collateral=3 SOL + 1 mSOL($595)|Safety review=4.05 / 10(Not passed)"
      && facts(wd) === "Collateral=2.5 SOL($350)|Safety review=4.05 / 10(Not passed)"
      && close.reviewDetails?.metrics[2]?.tooltip === HUBBLE_EXIT_SAFETY_TOOLTIP && wd.reviewDetails?.metrics[1]?.tooltip === HUBBLE_EXIT_SAFETY_TOOLTIP
      && HUBBLE_EXIT_SAFETY_TOOLTIP === HUBBLE_REVIEW_TOOLTIP && HUBBLE_EXIT_SAFETY_TOOLTIP.length < 200 && !/Not reviewed/.test(facts(close) + facts(wd)),
    `${facts(close)} || ${facts(wd)}`);
  add("HBX-8: it carries the row's loan (the action's identity) and the wallet's own USDH / USDC",
    JSON.stringify(close.reviewDetails?.hubbleExit?.row.hubbleLoan) === JSON.stringify(LOAN.hubbleLoan) && close.reviewDetails?.hubbleExit?.row.id === LOAN.id
      && close.reviewDetails?.hubbleExit?.walletStables.usdhRaw === "0", JSON.stringify(close.reviewDetails?.hubbleExit?.walletStables));

  const noRate = exitsFor([withRow(LOAN, { borrowRatePct: null })])[0];
  add("HBX-8: no rate read → the figure is left out (never a guess), the rest stands",
    noRate?.descriptionOverride === "Repay the 190.50 USDH you owe and get your 3 SOL + 1 mSOL back, in one transaction."
      && facts(noRate).startsWith("Debt=190.50 USDH|"), String(noRate?.descriptionOverride));

  const dust = [
    exitsFor([withRow(COLL, { valueUsd: MIN_HUBBLE_EXIT_USD - 0.01 })]),
    exitsFor([withRow(LOAN, { valueUsd: 0.3 - 0.5, hubbleLoan: { ...LOAN.hubbleLoan!, debtRaw: "500000" } })]),
  ];
  const kept = [
    exitsFor([withRow(COLL, { valueUsd: MIN_HUBBLE_EXIT_USD })]),
    exitsFor([withRow(COLL, { valueUsd: null })]),
    exitsFor([withRow(LOAN, { valueUsd: 5 - 0.5, hubbleLoan: { ...LOAN.hubbleLoan!, debtRaw: "500000" } })]),
  ];
  add(`HBX-8: pure dust (collateral and debt both under $${MIN_HUBBLE_EXIT_USD}) gets no card; $1 does; an unpriced loan keeps its card (shown in tokens, no $)`,
    dust.every((x) => x.length === 0) && kept.every((x) => x.length === 1)
      && !(kept[1][0].reviewDetails?.metrics ?? []).some((m) => m.subValue?.startsWith("$")) && kept[1][0].amount === undefined,
    `${dust.map((x) => x.length).join(",")} / ${kept.map((x) => x.length).join(",")}`);
  const none = [
    exitsFor([withRow(LOAN, { hubbleLoan: undefined })]),
    exitsFor([withRow(LOAN, { source: "kamino" })]),
    exitsFor([withRow(LOAN, { hubbleLoan: { ...LOAN.hubbleLoan!, collateral: LOAN.hubbleLoan!.collateral.map((c) => ({ ...c, raw: "0" })) } })]),
    exitsFor([{ id: "debt18g", source: "hubble", type: "protocol", symbol: "USDH", side: "borrowed", amount: "1", uiAmount: 5, detection: "protocol_api", valueUsd: 5 } as WalletPosition]),
  ];
  const dustOnly = exitsFor([withRow(COLL, { valueUsd: null, hubbleLoan: { ...COLL.hubbleLoan!, collateral: [{ index: 5, mint: FTT_MINT, raw: "12800", decimals: 6, symbol: "FTT" }] } })]);
  const withDust = exitsFor([withRow(COLL, { hubbleLoan: { ...COLL.hubbleLoan!, collateral: [...COLL.hubbleLoan!.collateral, { index: 5, mint: FTT_MINT, raw: "12800", decimals: 6, symbol: "FTT" }] } })]);
  add("HBX-8: ignorable dust is not what comes back — a loan holding only dust gets no card; beside real collateral it is not named",
    dustOnly.length === 0 && withDust.length === 1 && !/FTT/.test(String(withDust[0].descriptionOverride)) && !/FTT/.test(String(withDust[0].impactTextOverride)),
    `${dustOnly.length} ${withDust[0]?.descriptionOverride}`);
  add("HBX-8: no card for a row without its loan identity, a non-Hubble row, or a loan with no collateral; the same loan twice is one card",
    none.every((x) => x.length === 0) && exitsFor([LOAN, withRow(LOAN, { id: "dup" })]).length === 1, none.map((x) => x.length).join(","));

  const stables = hubbleExitWalletStables([
    stable("USDH", USDH_MINT, "50000000"), stable("USDC", USDC_MINT, "400000000"),
    stable("kUSDC", USDC_MINT, "999", { detection: "protocol_api" }), stable("fake", "So11111111111111111111111111111111111111112", "7"),
  ]);
  add("HBX-8: the wallet's own USDH and USDC — direct balances of the exact mints only",
    stables.usdhRaw === "50000000" && stables.usdcRaw === "400000000", JSON.stringify(stables));

  const engineSrc = read("suggestions/engine.ts");
  const at = (x: string) => engineSrc.indexOf(x);
  add("HBX-8: beside the other exit cards — after the Meteora one, before Staking, in the engine's order and in Top Pick priority",
    CATEGORY_PRIORITY.hubble_exit === CATEGORY_PRIORITY.meteora_exit
      && at("deriveHubbleExitSuggestions(inputs") > at("deriveMeteoraExitSuggestions(inputs") && at("deriveHubbleExitSuggestions(inputs") < at("const staking = deriveStakingSuggestion"), "order");
  const po = read("suggestions/positionOptimizationAssessment.ts"), rb = read("suggestions/rebalanceAssessment.ts");
  add("HBX-8: no double-up — Position Optimization skips Hubble collateral and excludes a loan as a liability; Rebalance never sources a Hubble row",
    po.includes('if (p.source === "hubble" && p.side !== "borrowed") continue;') && po.includes('reviewEligibilityState = "excluded_liability"')
      && rb.includes('if (cls === "hubble_debt") return exclude(') && rb.includes('cls === "protocol_other") return exclude("existing_position_only"'), "branches");

  const repaid = exitsFor([withRow(LOAN, { borrowRatePct: 15, hubbleLoan: { ...LOAN.hubbleLoan!, debtRaw: "0" } })])[0];
  const rerated = exitsFor([withRow(LOAN, { borrowRatePct: 5 })])[0];
  add("HBX-8: Keep — the card carries its dismissal signature (the loan, close or withdraw, share, rate); repaying or a new rate brings it back",
    cc.dismissalSignature != null && cc.dismissalSignature.startsWith("hubble_exit:") && cc.dismissalSignature.includes(LOAN.hubbleLoan!.metadata)
      && repaid.dismissalSignature !== close.dismissalSignature && rerated.dismissalSignature !== close.dismissalSignature, String(cc.dismissalSignature));

  /* HBX-9 — the review's footer */
  const exit = close.reviewDetails!.hubbleExit!;
  const debt = 190_500_000n;
  add("HBX-9: a close the wallet can't pay for (USDH + USDC under the debt + buffer) is greyed with the reason; enough → open; a withdraw is never blocked here",
    hubbleExitBlockedReason({ ...exit, walletStables: { usdhRaw: "50000000", usdcRaw: "100000000" } }) === HUBBLE_NOT_ENOUGH_FUNDS
      && hubbleExitBlockedReason({ ...exit, walletStables: { usdhRaw: "50000000", usdcRaw: String(debt) } }) === null
      && hubbleExitBlockedReason({ ...exit, walletStables: { usdhRaw: String(debt), usdcRaw: "0" } }) === HUBBLE_NOT_ENOUGH_FUNDS /* the buffer */
      && hubbleExitBlockedReason(wd.reviewDetails!.hubbleExit!) === null, "blocked");
  const footer = read("components/hubble/HubbleExitFooter.tsx");
  const review = read("components/SuggestionReviewModal.tsx");
  add("HBX-9: the footer — Keep (the Dismiss durations) beside Close Loan / Withdraw All, straight to the shared review (HubbleFlow), Keep greyed while preparing; the plain Dismiss stands aside",
    footer.includes("useHubbleFlow(exit.row, exit.action") && footer.includes("void flow.start();") && footer.includes("<HubbleSteps flow={flow} onClose={onClose} />")
      && footer.includes("DISMISS_DURATION_OPTIONS") && footer.includes("disabled: preparing") && footer.includes("busy: preparing") && footer.includes("review-modal__primary-action--disabled")
      && review.includes("{details.hubbleExit && !details.lstExit && !details.meteoraExit && !swapLeg && !lendAction && !stakeAction && (")
      && review.includes("{onDismiss && !details.lstExit && !details.meteoraExit && !details.hubbleExit && !details.orcaExit && (") /* AMENDED 2026-12-15: the Orca exit card stands aside too */ && !/Ashot/.test(footer), "footer");
  add("HBX-9: greyed by `blocked` alone — an earlier attempt's notice is shown beside the reason, never instead of the greyed action",
    footer.includes("if (blocked) {") && !footer.includes("blocked && !notice") && /if \(blocked\) \{[\s\S]{0,600}\{notice && <InfoBanner[\s\S]{0,200}<InfoBanner title=\{blocked\} \/>/.test(footer), "footer");
  const card = toSuggestionCards([close])[0];
  add("HBX-9: the card keeps its Keep signature through the card mapper", card.dismissalSignature === close.dismissalSignature, String(card.dismissalSignature));

  const states = STAKE_STATES.filter((x) => x.group === HUBBLE_EXIT_GROUP);
  const rails = states.map((x) => buildStakeWalkthroughRail(x.market, x.extraPositions));
  const page = read("pages/SwapWalkthroughPage.tsx");
  add("HBX-9: the walkthrough's two exit-card states (close a loan, collateral only) run the production rail and open the card; listed with the Hubble states, on the pretend Hubble seam",
    states.map((x) => x.key).join(",") === "hubble-exit-close,hubble-exit-withdraw"
      && states.every((x, i) => x.openId != null && rails[i].cards.some((c) => c.id === x.openId))
      && page.includes("group !== SANCTUM_GROUP && group !== HUBBLE_EXIT_GROUP") && page.includes("aria-label={`Hubble states: ${HUBBLE_EXIT_GROUP}`}")
      && /<HubbleSeamContext\.Provider value=\{railHubbleSeam\}>/.test(page), states.map((x) => x.key).join(","));
  add("HBX-9: the wording is in approvedCopy, marked for review",
    /HUBBLE EXIT CARD[\s\S]{0,600}NEW WORDING — for Ashot's review \(2026-12-15\)/.test(read("state/approvedCopy.ts")), "copy");
}
