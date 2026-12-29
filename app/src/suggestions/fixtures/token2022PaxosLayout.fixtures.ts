/**
 * Token-2022 reader — the Paxos mint layout (PAXG; PYUSD carries the same extension set).
 *
 * WHY. A wallet holding PAXG lost the "Earn Yield on USDC" card and its PAXG read as unresolved, for two
 * reasons in our own reader: (a) the mint carries ConfidentialTransferFeeConfig (extension 16), which the
 * table did not know, so the whole token failed closed as "extension unsupported"; (b) the mint carries a
 * transfer-hook slot whose program is NOT set, and any slot was treated as a live hook.
 *
 * EVIDENCE. PAXG_MINT_ACCOUNT_BASE64 is the real mint account 5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW,
 * read from the public keyless Solana RPC on 2026-12-22 (getAccountInfo, base64, slot 484656898, 861 bytes;
 * saved in wealthsmith-port/tools/paxg-build-prep-2026-12-22/records/rpc_mint_b64.json). It is decoded here
 * by the SAME function the wallet read uses (decodeToken2022MintFacts) with the installed @solana/spl-token.
 *
 * The HOLDER account is SYNTHESIZED (no real holder account was read): 187 bytes — the size the chain reports
 * for a PAXG token account (saved record chain_frozen_accounts.json, "space": 187) — which is exactly the base
 * account + ImmutableOwner + TransferFeeAmount + TransferHookAccount. Its owner is the walkthrough wallet.
 *
 * The negative checks change ONE thing in the real bytes (hook program set / fee above zero / an unknown
 * extension id / frozen account) and must read exactly as before this fix.
 */
import * as spl from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import type { AccountInfo } from "@solana/web3.js";
import { computePortfolioCompleteness } from "../../wallet/portfolioCompleteness";
import { classifyPositionCoverage } from "../../wallet/safetyBufferCoverage";
import * as enrich from "../../wallet/token2022Enrichment";
import * as T22 from "../../wallet/token2022PositionAssessment";
import type { Token2022AccountFacts, Token2022MintFacts } from "../../wallet/token2022PositionAssessment";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { FixtureCheck } from "./fixtureCheck";

const PAXG_MINT = "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW";
const PYUSD_MINT = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
const WALKTHROUGH_WALLET = "GdxxRejTS1VWftHBxecT6nGpNzqfDKHBYk6ddfurCu9L";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const RECORDED_SLOT = 484656898;
/** Solana epoch at the recorded slot (432,000 slots per epoch). */
const RECORDED_EPOCH = BigInt(Math.floor(RECORDED_SLOT / 432000));

/** Real PAXG mint account data, public RPC, 2026-12-22, slot 484656898. */
export const PAXG_MINT_ACCOUNT_BASE64 =
  "AQAAAA3MDxVuP4Gv174IU4fUuapIlLl9EBLDUJh2vNHj4c9wDUVEJQEAAAAGAQEAAAAXhTJh72q4Uypn8FOGWq0xKT/PB88SCrW5oVcGVI3AKwAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQMAIAAXhTJh72q4Uypn" +
  "8FOGWq0xKT/PB88SCrW5oVcGVI3AKwwAIAAXhTJh72q4Uypn8FOGWq0xKT/PB88SCrW5oVcGVI3AKwEAbAAXhTJh72q4Uypn8FOGWq0xKT/PB88SCrW5oVcG" +
  "VI3AKxeFMmHvarhTKmfwU4ZarTEpP88HzxIKtbmhVwZUjcArAAAAAAAAAADOAwAAAAAAAAAAAAAAAAAAAADOAwAAAAAAAAAAAAAAAAAAAAAEAEEAF4UyYe9q" +
  "uFMqZ/BThlqtMSk/zwfPEgq1uaFXBlSNwCsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAIEAF4UyYe9quFMqZ/BThlqtMSk/zwfPEgq1uaFX" +
  "BlSNwCsm0cx6nT0Kf+Fu2TflaERKcxbP98dKRVQu4LCksu7ubQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAADgBAABeFMmHvarhTKmfwU4ZarTEpP88HzxIKtbmhVwZUjcArAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASAEAAF4UyYe9q" +
  "uFMqZ/BThlqtMSk/zwfPEgq1uaFXBlSNwCs/cwc8VWbAmSFo3qijrArktOEY24VSDxZFs2mL/MwkDRMAqQAXhTJh72q4Uypn8FOGWq0xKT/PB88SCrW5oVcG" +
  "VI3AKz9zBzxVZsCZIWjeqKOsCuS04RjbhVIPFkWzaYv8zCQNCAAAAFBBWCBHb2xkBAAAAFBBWEdNAAAAaHR0cHM6Ly90b2tlbi1tZXRhZGF0YS5wYXhvcy5j" +
  "b20vcGF4Z19tZXRhZGF0YS9wcm9kL3NvbGFuYS9wYXhnX21ldGFkYXRhLmpzb24AAAAA";

/** Extension set of the PYUSD mint, from the saved chain record (rpc_pyusd_mint.json, slot 484658665): the same eight as PAXG, hook program null, fee 0. */
const PYUSD_MINT_EXTENSION_IDS = [3, 12, 1, 4, 16, 14, 18, 19];

/** 165-byte padded base + 1 account-type byte; extensions (type u16, length u16, data) follow. Same for mints and token accounts. */
const BASE_LEN = 166;

const paxgMintBytes = (): Buffer => Buffer.from(PAXG_MINT_ACCOUNT_BASE64, "base64");

/** Walk the raw extension list. */
function rawExtensions(data: Buffer): Array<{ id: number; typeAt: number; dataStart: number; length: number }> {
  const out: Array<{ id: number; typeAt: number; dataStart: number; length: number }> = [];
  let i = BASE_LEN;
  while (i + 4 <= data.length) {
    const id = data.readUInt16LE(i);
    const length = data.readUInt16LE(i + 2);
    if (id === 0) break;
    out.push({ id, typeAt: i, dataStart: i + 4, length });
    i += 4 + length;
  }
  return out;
}

const info = (data: Buffer): AccountInfo<Buffer> => ({ data, owner: spl.TOKEN_2022_PROGRAM_ID, executable: false, lamports: 1 });

function mintFacts(data: Buffer): Token2022MintFacts {
  return enrich.decodeToken2022MintFacts(spl, new PublicKey(PAXG_MINT), info(data), { currentEpoch: RECORDED_EPOCH, epochKnown: true, currentSlot: RECORDED_SLOT });
}

/** A 187-byte PAXG holder account in the program's layout (synthesized — see the header). */
function holderAccountBytes(amountRaw: bigint, state: 1 | 2 = 1): Buffer {
  const b = Buffer.alloc(187);
  new PublicKey(PAXG_MINT).toBuffer().copy(b, 0);
  new PublicKey(WALKTHROUGH_WALLET).toBuffer().copy(b, 32);
  b.writeBigUInt64LE(amountRaw, 64);
  b.writeUInt8(state, 108);
  b.writeUInt8(2, 165); // account type: token account
  let i = BASE_LEN;
  b.writeUInt16LE(7, i); b.writeUInt16LE(0, i + 2); i += 4;            // ImmutableOwner
  b.writeUInt16LE(2, i); b.writeUInt16LE(8, i + 2); i += 4 + 8;        // TransferFeeAmount (withheld 0)
  b.writeUInt16LE(15, i); b.writeUInt16LE(1, i + 2);                   // TransferHookAccount (transferring = false)
  return b;
}

/** Decode the holder account the way the wallet read does (unpackAccount + extension ids). */
function holderFacts(amountRaw: bigint, state: 1 | 2 = 1): Token2022AccountFacts {
  const acct = spl.unpackAccount(new PublicKey(WALKTHROUGH_WALLET), info(holderAccountBytes(amountRaw, state)), spl.TOKEN_2022_PROGRAM_ID);
  const withheld = spl.getTransferFeeAmount(acct)?.withheldAmount ?? null;
  return {
    address: "paxg-holder-account", mint: acct.mint.toBase58(), owner: acct.owner.toBase58(), ownerProgram: T22.TOKEN_2022_PROGRAM_ID,
    amountRaw: acct.amount.toString(), accountState: !acct.isInitialized ? 0 : acct.isFrozen ? 2 : 1, isClosed: false,
    accountExtensionTypes: spl.getExtensionTypes(acct.tlvData), withheldRaw: withheld != null ? withheld.toString() : null,
    fresh: true, sourceSlot: RECORDED_SLOT,
  };
}

const ONE_PAXG = 1_000_000n;
const assess = (mint: Token2022MintFacts, acc: Token2022AccountFacts = holderFacts(ONE_PAXG)) => T22.assessToken2022Position([acc], mint);

/** The PAXG wallet row after the Token-2022 step, as the wallet read builds it (unnamed, Jupiter-verified, priced). */
function paxgRow(mint: Token2022MintFacts): WalletPosition {
  const base: WalletPosition = {
    id: "paxg", source: "wallet", type: "token", symbol: "5GgR…wSwW", name: "Unknown token", mint: PAXG_MINT,
    amount: ONE_PAXG.toString(), uiAmount: 1, decimals: 6, detection: "direct_wallet_balance", priceUsd: 3600, valueUsd: 3600,
    listing: { symbol: "PAXG", name: "PAX Gold", iconUrl: null, meme: false, stable: false, source: "jupiter_verified" },
  };
  return T22.applyToken2022Assessment(base, assess(mint), 6, 3600, true);
}
const usdcRow = (usd: number): WalletPosition => ({ id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: USDC_MINT, amount: String(usd * 1e6), uiAmount: usd, decimals: 6, detection: "direct_wallet_balance", priceUsd: 1, valueUsd: usd });

export function runToken2022PaxosLayoutFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, fn: () => boolean | string) => {
    try { const r = fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };

  // ---- The recorded mint itself ----
  add("PX-1: recorded PAXG mint carries exactly extensions 3, 12, 1, 4, 16, 14, 18, 19", () => {
    const ids = rawExtensions(paxgMintBytes()).map((e) => e.id);
    return ids.join(",") === "3,12,1,4,16,14,18,19" || `got ${ids.join(",")}`;
  });
  add("PX-2: its transfer-hook slot is 64 bytes with an authority set and an all-zero program (no hook program)", () => {
    const data = paxgMintBytes();
    const hook = rawExtensions(data).find((e) => e.id === 14);
    if (!hook) return "no hook slot";
    return hook.length === 64 && spl.TRANSFER_HOOK_SIZE === 64 && data.subarray(hook.dataStart + 32, hook.dataStart + 64).every((x) => x === 0) && !data.subarray(hook.dataStart, hook.dataStart + 32).every((x) => x === 0);
  });
  add("PX-3: extension ids 16 and 17 are the two the installed library skips between 15 and 18", () =>
    T22.EXT.ConfidentialTransferFeeConfig === 16 && T22.EXT.ConfidentialTransferFeeAmount === 17 && spl.ExtensionType.TransferHookAccount === 15 && spl.ExtensionType.MetadataPointer === 18 && !(16 in spl.ExtensionType) && !(17 in spl.ExtensionType));

  // ---- The fix: the real layout reads fully transferable ----
  add("PX-4: decoded PAXG mint → no live hook, fee 0, not paused, not non-transferable", () => {
    const m = mintFacts(paxgMintBytes());
    return (m.hasTransferHook === false && m.transferFee?.currentBps === 0 && m.transferFee?.currentMaxFeeRaw === "0" && m.transferFeeUnresolved === false && m.nonTransferable === false && m.paused === undefined && m.hasConfidentialMint === true) || `hasTransferHook ${m.hasTransferHook}, fee ${JSON.stringify(m.transferFee)}`;
  });
  add("PX-5: holder account decodes to ImmutableOwner + TransferFeeAmount + TransferHookAccount (187 bytes)", () => {
    const a = holderFacts(ONE_PAXG);
    return holderAccountBytes(ONE_PAXG).length === 187 && [...a.accountExtensionTypes].sort((x, y) => x - y).join(",") === "2,7,15" && a.amountRaw === "1000000" && a.accountState === 1 && a.mint === PAXG_MINT;
  });
  add("PX-6: PAXG position reads fully_transferable; transferable == nominal; nothing unresolved", () => {
    const r = assess(mintFacts(paxgMintBytes()));
    return (r.transferabilityState === "fully_transferable" && r.transferableRaw === "1000000" && r.nominalRaw === "1000000" && r.unresolvedRaw === "0" && r.unavailableRaw === "0" && r.feeState === "none") || `${r.transferabilityState}: ${r.restrictionReasons.join("; ")}`;
  });
  add("PX-7: PAXG row maps to fully_withdrawable with a liquid value", () => {
    const w = paxgRow(mintFacts(paxgMintBytes()));
    return (w.withdrawalState === "fully_withdrawable" && w.liquidValueUsd === 3600 && w.valueUsd === 3600) || `${w.withdrawalState} / ${w.liquidValueUsd}`;
  });
  add("PX-8: wallet with USDC + PAXG → transferability complete, lending suggestion not blocked", () => {
    const c = computePortfolioCompleteness([usdcRow(4200), paxgRow(mintFacts(paxgMintBytes()))], { requiredBufferUsd: 0 });
    return (c.transferabilityState === "complete" && c.liquidityState === "complete" && c.directLendingSuggestionState === "complete") || `transferability ${c.transferabilityState}, liquidity ${c.liquidityState}, lending ${c.directLendingSuggestionState}`;
  });
  add("PX-9: PAXG never counts toward the Safety Buffer", () => {
    const s = classifyPositionCoverage(paxgRow(mintFacts(paxgMintBytes())));
    return s.verifiedLiquidValueUsd === 0 || `counted ${s.verifiedLiquidValueUsd}`;
  });
  add("PX-10: PYUSD's extension set (same eight, hook program empty, fee 0) reads fully_transferable", () => {
    const m: Token2022MintFacts = { mint: PYUSD_MINT, mintOwnerProgram: T22.TOKEN_2022_PROGRAM_ID, mintExtensionTypes: PYUSD_MINT_EXTENSION_IDS, nonTransferable: false, hasTransferHook: false, hasConfidentialMint: true, transferFee: { currentBps: 0, currentMaxFeeRaw: "0" }, fresh: true, sourceSlot: 484658665 };
    const r = T22.assessToken2022Position([{ ...holderFacts(2_000_000_000n), mint: PYUSD_MINT }], m);
    return (r.transferabilityState === "fully_transferable" && r.transferableRaw === "2000000000") || `${r.transferabilityState}: ${r.restrictionReasons.join("; ")}`;
  });

  // ---- The table entries carry their true meaning ----
  add("PX-11: extension 16 is a mint-level setting with no effect on a public balance; 17 is account-level and unresolved", () => {
    const c16 = T22.EXTENSION_IMPACT_MATRIX[16], c17 = T22.EXTENSION_IMPACT_MATRIX[17];
    return c16?.name === "ConfidentialTransferFeeConfig" && c16.scope === "mint" && c16.impact === "no_liquidity_effect" && c17?.name === "ConfidentialTransferFeeAmount" && c17.scope === "account" && c17.impact === "unresolved_without_tx_context";
  });
  add("PX-12: an account carrying extension 17 (confidential withheld fees) stays unresolved, transferable null", () => {
    const m = mintFacts(paxgMintBytes());
    const both = assess(m, { ...holderFacts(ONE_PAXG), accountExtensionTypes: [7, 2, 15, 5, 17] });
    const only17 = assess(m, { ...holderFacts(ONE_PAXG), accountExtensionTypes: [7, 2, 15, 17] });
    return (both.transferabilityState === "confidential_unresolved" && both.transferableRaw === null && only17.transferabilityState === "confidential_unresolved" && only17.transferableRaw === null) || `${both.transferabilityState} / ${only17.transferabilityState}`;
  });

  // ---- Negative: one change to the real bytes, read exactly as before ----
  add("PX-13: NEGATIVE hook program set → hook_unresolved, transferable null", () => {
    const data = paxgMintBytes();
    const hook = rawExtensions(data).find((e) => e.id === 14)!;
    new PublicKey(WALKTHROUGH_WALLET).toBuffer().copy(data, hook.dataStart + 32); // any non-zero program id
    const m = mintFacts(data);
    const r = assess(m);
    return (m.hasTransferHook === true && r.transferabilityState === "hook_unresolved" && r.transferableRaw === null && r.unresolvedRaw === "1000000") || `${m.hasTransferHook} / ${r.transferabilityState}`;
  });
  add("PX-14: NEGATIVE a single non-zero byte in the hook program → still a live hook", () => {
    const data = paxgMintBytes();
    const hook = rawExtensions(data).find((e) => e.id === 14)!;
    data.writeUInt8(1, hook.dataStart + 63);
    const r = assess(mintFacts(data));
    return (mintFacts(data).hasTransferHook === true && r.transferabilityState === "hook_unresolved" && r.transferableRaw === null) || r.transferabilityState;
  });
  add("PX-15: NEGATIVE transfer fee 1% → deterministic fee, net = nominal − fee (and capped at the maximum)", () => {
    const withFee = (maxFee: bigint) => {
      const data = paxgMintBytes();
      const fee = rawExtensions(data).find((e) => e.id === 1)!;
      // TransferFeeConfig: two authorities (64) + withheld (8), then older and newer fee: epoch u64, maximum u64, bps u16.
      for (const at of [72, 90]) { data.writeBigUInt64LE(maxFee, fee.dataStart + at + 8); data.writeUInt16LE(100, fee.dataStart + at + 16); }
      return data;
    };
    const m = mintFacts(withFee(1_000_000_000n));
    const r = assess(m);
    const rc = assess(mintFacts(withFee(5000n)));
    return (m.transferFee?.currentBps === 100 && r.transferabilityState === "transferable_with_deterministic_fee" && r.estimatedTransferFeeRaw === "10000" && r.transferableRaw === "990000" && rc.estimatedTransferFeeRaw === "5000" && rc.transferableRaw === "995000" && T22.transferabilityToWithdrawalState(r.transferabilityState) === "partially_withdrawable") || `${r.transferabilityState} fee ${r.estimatedTransferFeeRaw}`;
  });
  add("PX-16: NEGATIVE an unknown extension id on the mint (16 rewritten to 24, and to 99) → extension_unsupported, transferable null", () =>
    [24, 99].every((unknownId) => {
      const data = paxgMintBytes();
      const ext = rawExtensions(data).find((e) => e.id === 16)!;
      data.writeUInt16LE(unknownId, ext.typeAt);
      const r = assess(mintFacts(data));
      return r.transferabilityState === "extension_unsupported" && r.transferableRaw === null && r.unresolvedRaw === "1000000";
    }));
  add("PX-17: NEGATIVE an unknown extension id on the holder account → extension_unsupported", () => {
    const r = assess(mintFacts(paxgMintBytes()), { ...holderFacts(ONE_PAXG), accountExtensionTypes: [7, 2, 15, 99] });
    return (r.transferabilityState === "extension_unsupported" && r.transferableRaw === null) || r.transferabilityState;
  });
  add("PX-18: NEGATIVE frozen holder account → frozen, transferable 0, value still recognized", () => {
    const r = assess(mintFacts(paxgMintBytes()), holderFacts(ONE_PAXG, 2));
    return (r.transferabilityState === "frozen" && r.transferableRaw === "0" && r.unavailableRaw === "1000000" && r.recognizedRaw === "1000000") || r.transferabilityState;
  });
  add("PX-19: NEGATIVE paused / pause unread / non-transferable on this layout → as before", () => {
    const m = mintFacts(paxgMintBytes());
    const paused = assess({ ...m, mintExtensionTypes: [...m.mintExtensionTypes, 26], paused: true });
    const unread = assess({ ...m, mintExtensionTypes: [...m.mintExtensionTypes, 26], paused: null });
    const nonTransferable = assess({ ...m, mintExtensionTypes: [...m.mintExtensionTypes, 9], nonTransferable: true });
    return (paused.transferabilityState === "paused" && paused.transferableRaw === "0" && unread.transferabilityState === "unresolved" && unread.transferableRaw === null && nonTransferable.transferabilityState === "non_transferable" && nonTransferable.transferableRaw === "0") || `${paused.transferabilityState} / ${unread.transferabilityState} / ${nonTransferable.transferabilityState}`;
  });
  add("PX-20: NEGATIVE hook marker on the account while the mint shows NO hook slot → still hook_unresolved", () => {
    const m = mintFacts(paxgMintBytes());
    const r = assess({ ...m, mintExtensionTypes: m.mintExtensionTypes.filter((id) => id !== 14) });
    return (r.transferabilityState === "hook_unresolved" && r.transferableRaw === null) || r.transferabilityState;
  });
  add("PX-21: NEGATIVE a hook slot of the wrong size is treated as a live hook; only the program half decides", () =>
    T22.transferHookProgramIsSet(null) === false && T22.transferHookProgramIsSet(new Uint8Array(64)) === false
    && T22.transferHookProgramIsSet(new Uint8Array(63)) === true && T22.transferHookProgramIsSet(new Uint8Array(96)) === true && T22.transferHookProgramIsSet(new Uint8Array(0)) === true
    && T22.transferHookProgramIsSet(Uint8Array.from({ length: 64 }, (_, i) => (i === 40 ? 7 : 0))) === true
    && T22.transferHookProgramIsSet(Uint8Array.from({ length: 64 }, (_, i) => (i < 32 ? 9 : 0))) === false);
  add("PX-22: NEGATIVE fee config present but the epoch could not be read → unresolved, transferable null", () => {
    const m = enrich.decodeToken2022MintFacts(spl, new PublicKey(PAXG_MINT), info(paxgMintBytes()), { currentEpoch: 0n, epochKnown: false, currentSlot: RECORDED_SLOT });
    const r = assess(m);
    return (m.transferFeeUnresolved === true && r.transferabilityState === "unresolved" && r.transferableRaw === null) || r.transferabilityState;
  });

  // ---- The decision record ----
  add("PX-23: the empty-hook-slot rule is a dated owner decision quoting his answer", () => {
    const d = T22.TOKEN_2022_EMPTY_HOOK_SLOT_DECISION;
    return d.decidedAt === "2026-12-22" && d.decidedByRole === "ws_product_owner" && d.ownerWords.length === 1 && d.ownerWords[0].answer === "Yes"
      && d.ownerWords[0].question === "Ship the reader fix now, with \"empty hook slot = no hook\"?" && T22.TOKEN_2022_ASSESSMENT_VERSION === "1.1.0";
  });

  // ---- Review 2026-12-23, note N1: the same extension twice ----
  add("PX-25: NEGATIVE the hook slot twice (first empty, second WITH a program) → extension_unsupported, never fully transferable; a repeated id on the account too", () => {
    const program = Buffer.alloc(64); program.fill(9, 32);
    const twice = mintFacts(appendExtension(paxgMintBytes(), 14, program));
    const r = assess(twice);
    const once = assess(mintFacts(paxgMintBytes()));
    const acct = holderFacts(ONE_PAXG);
    const acctTwice = assess(mintFacts(paxgMintBytes()), { ...acct, accountExtensionTypes: [...acct.accountExtensionTypes, 7] });
    return (twice.mintExtensionTypes.filter((id) => id === 14).length === 2 && twice.hasTransferHook === false
      && r.transferabilityState === "extension_unsupported" && r.transferableRaw === null && r.restrictionReasons.some((x) => x === "repeated extension(s): 14")
      && acctTwice.transferabilityState === "extension_unsupported" && acctTwice.transferableRaw === null
      && once.transferabilityState === "fully_transferable") || `${r.transferabilityState} / ${acctTwice.transferabilityState} / ${once.transferabilityState}`;
  });

  return checks;
}

/** Append one more extension entry after the mint's last one. */
function appendExtension(data: Buffer, id: number, body: Buffer): Buffer {
  const all = rawExtensions(data);
  const last = all[all.length - 1];
  const head = Buffer.alloc(4);
  head.writeUInt16LE(id, 0); head.writeUInt16LE(body.length, 2);
  return Buffer.concat([data.subarray(0, last.dataStart + last.length), head, body]);
}

/**
 * The REAL read path (fetchToken2022Assessments) on a stand-in connection that serves the recorded bytes — no network.
 * Review 2026-12-23, finding S1: PX-22 hands `epochKnown: false` straight to the decoder, so it could not see that
 * the wallet read itself never produced that value.
 */
export async function runToken2022PaxosReadPathFixtureChecks(): Promise<FixtureCheck[]> {
  const checks: FixtureCheck[] = [];
  const HOLDER_ACCOUNT = "So11111111111111111111111111111111111111112"; // any valid address; the stand-in serves the holder bytes for it
  const read = async (mint: Buffer, epoch: number | "fails") => {
    const connection = {
      getSlot: async () => RECORDED_SLOT,
      getEpochInfo: async () => { if (epoch === "fails") throw new Error("epoch read failed"); return { epoch }; },
      getMultipleAccountsInfo: async (keys: PublicKey[]) => keys.map((k) => (k.toBase58() === PAXG_MINT ? info(mint) : info(holderAccountBytes(ONE_PAXG)))),
    };
    return (await enrich.fetchToken2022Assessments(connection as never, [{ address: HOLDER_ACCOUNT, mint: PAXG_MINT }])).get(PAXG_MINT);
  };
  const add = async (name: string, fn: () => Promise<boolean | string>) => {
    try { const r = await fn(); checks.push({ name, pass: r === true, detail: r === true ? "ok" : typeof r === "string" ? r : "unexpected result" }); }
    catch (e) { checks.push({ name, pass: false, detail: `threw: ${e instanceof Error ? e.message : String(e)}` }); }
  };
  /** The recorded mint with a 5% transfer fee in force since epoch 100 (the newer-fee slot of TransferFeeConfig). */
  const feeActive = (): Buffer => {
    const d = paxgMintBytes();
    const fee = rawExtensions(d).find((e) => e.id === 1)!;
    d.writeBigUInt64LE(100n, fee.dataStart + 90); d.writeBigUInt64LE(10n ** 12n, fee.dataStart + 98); d.writeUInt16LE(500, fee.dataStart + 106);
    return d;
  };

  await add("PX-24: WALLET READ a 5% fee in force: epoch read OK → 950,000 of 1,000,000; epoch read FAILS → unresolved, never \"no fee\"; the recorded PAXG mint (fee 0) with a failed epoch read is unresolved too", async () => {
    const ok = await read(feeActive(), Number(RECORDED_EPOCH));
    const failed = await read(feeActive(), "fails");
    const paxgOk = await read(paxgMintBytes(), Number(RECORDED_EPOCH));
    const paxgFailed = await read(paxgMintBytes(), "fails");
    const epochZero = await read(feeActive(), 0); // epoch 0 is a real, successfully read epoch: the fee is not yet in force
    return (ok?.transferabilityState === "transferable_with_deterministic_fee" && ok.transferableRaw === "950000" && ok.estimatedTransferFeeRaw === "50000"
      && failed?.transferabilityState === "unresolved" && failed.transferableRaw === null && failed.restrictionReasons.some((x) => x.includes("transfer fee config unresolved"))
      && paxgOk?.transferabilityState === "fully_transferable" && paxgOk.transferableRaw === "1000000"
      && paxgFailed?.transferabilityState === "unresolved" && paxgFailed.transferableRaw === null
      && epochZero?.transferabilityState === "fully_transferable") || `${ok?.transferabilityState}/${ok?.transferableRaw} | ${failed?.transferabilityState}/${failed?.transferableRaw} | ${paxgOk?.transferabilityState} | ${paxgFailed?.transferabilityState} | ${epochZero?.transferabilityState}`;
  });
  await add("PX-26: WALLET READ the hook slot twice (first empty, second with a program) is refused through the real read path", async () => {
    const program = Buffer.alloc(64); program.fill(9, 32);
    const r = await read(appendExtension(paxgMintBytes(), 14, program), Number(RECORDED_EPOCH));
    return (r?.transferabilityState === "extension_unsupported" && r.transferableRaw === null) || `${r?.transferabilityState}`;
  });

  return checks;
}
