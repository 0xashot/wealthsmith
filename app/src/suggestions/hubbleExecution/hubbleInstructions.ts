/**
 * hubbleInstructions — PURE builders of the instructions a Hubble exit plan is made of (2026-12-15). No RPC: every
 * address comes from an expectation the server read from the chain. Used by the server's builder, the fixtures and the
 * walkthrough (which builds real plan bytes for its pretend server), so all three encode the program's instructions
 * the same way.
 *
 * Anchor encoding by hand (the SDK has no builders): the 8-byte discriminator, then the Borsh arguments,
 * little-endian. Account order is the program's IDL (@hubbleprotocol/hubble-sdk dist/borrowing.json, IDL 0.1.23),
 * checked against Hubble's own app's full exit of 2026-11-21 (compute budget ×2, create + sync wrapped SOL,
 * repay_loan, withdraw_collateral, close wrapped SOL).
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { HUBBLE_PROGRAM_ID, USDC_MINT, USDH_MINT, WSOL_MINT, type HubbleCollateralExpectation, type HubbleExpectation, type HubblePsmExpectation } from "./hubbleContracts";

/** Anchor instruction codes (sha256("global:<name>")[0..8]), hex. */
export const HUBBLE_IX = {
  repayLoan: "e05d904d3d118936",
  withdrawCollateral: "7387a86a8bd68a96",
  psmMint: "816c5ff8ac83a072",
} as const;

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";
export const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
/** SPL Token instruction tags the plan may use (on the wallet's own wrapped-SOL account only). */
export const TOKEN_SYNC_NATIVE = 17;
export const TOKEN_CLOSE_ACCOUNT = 9;

const pk = (a: string) => new PublicKey(a);
const meta = (address: string, isSigner: boolean, isWritable: boolean) => ({ pubkey: pk(address), isSigner, isWritable });
const u64 = (value: bigint | string) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(value)); return b; };

/** PURE. The wallet's associated token account for a mint (classic token program), or null for a bad key. */
export function hubbleWalletTokenAccount(wallet: string, mint: string): string | null {
  try {
    return PublicKey.findProgramAddressSync([pk(wallet).toBuffer(), pk(TOKEN_PROGRAM).toBuffer(), pk(mint).toBuffer()], pk(ATA_PROGRAM))[0].toBase58();
  } catch {
    return null;
  }
}

/** PURE. The PSM reserve: the program's PDA ["PSM", USDC mint] (Hubble.js getPsmPublicKey). */
export function hubblePsmReserveAddress(): string {
  return PublicKey.findProgramAddressSync([Buffer.from("PSM"), pk(USDC_MINT).toBuffer()], pk(HUBBLE_PROGRAM_ID))[0].toBase58();
}

function ata(wallet: string, mint: string): string {
  const a = hubbleWalletTokenAccount(wallet, mint);
  if (a == null) throw new Error("bad key");
  return a;
}

/** The wallet's own associated token account, created only if missing (create_idempotent), paid by the wallet. */
export function hubbleCreateAtaIx(wallet: string, mint: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(ATA_PROGRAM),
    data: Buffer.from([1]),
    keys: [meta(wallet, true, true), meta(ata(wallet, mint), false, true), meta(wallet, false, false), meta(mint, false, false), meta(SYSTEM_PROGRAM, false, false), meta(TOKEN_PROGRAM, false, false)],
  });
}

export function hubbleSyncNativeIx(wallet: string): TransactionInstruction {
  return new TransactionInstruction({ programId: pk(TOKEN_PROGRAM), data: Buffer.from([TOKEN_SYNC_NATIVE]), keys: [meta(ata(wallet, WSOL_MINT), false, true)] });
}

/** Close the wallet's wrapped-SOL account back to the wallet (unwraps the SOL collateral). */
export function hubbleCloseWsolIx(wallet: string): TransactionInstruction {
  return new TransactionInstruction({ programId: pk(TOKEN_PROGRAM), data: Buffer.from([TOKEN_CLOSE_ACCOUNT]), keys: [meta(ata(wallet, WSOL_MINT), false, true), meta(wallet, false, true), meta(wallet, true, false)] });
}

export function hubbleComputeLimitIx(units: number): TransactionInstruction {
  const b = Buffer.alloc(5); b[0] = 2; b.writeUInt32LE(units, 1);
  return new TransactionInstruction({ programId: pk(COMPUTE_BUDGET_PROGRAM), data: b, keys: [] });
}

export function hubbleComputePriceIx(microLamports: bigint): TransactionInstruction {
  const b = Buffer.alloc(9); b[0] = 3; b.writeBigUInt64LE(microLamports, 1);
  return new TransactionInstruction({ programId: pk(COMPUTE_BUDGET_PROGRAM), data: b, keys: [] });
}

/** repay_loan(amount: u64) — 11 accounts. The USDH comes from the wallet's own USDH account and is burned. */
export function hubbleRepayIx(e: HubbleExpectation, amountRaw: string): TransactionInstruction {
  const w = e.walletPublicKey;
  return new TransactionInstruction({
    programId: pk(HUBBLE_PROGRAM_ID),
    data: Buffer.concat([Buffer.from(HUBBLE_IX.repayLoan, "hex"), u64(amountRaw)]),
    keys: [
      meta(w, true, false), meta(e.market, false, true), meta(e.globalConfig, false, false), meta(e.borrowingVaults, false, false),
      meta(e.metadata, false, true), meta(USDH_MINT, false, true), meta(e.stablecoinMintAuthority, false, false),
      meta(ata(w, USDH_MINT), false, true), meta(e.burningVault, false, true), meta(e.burningVaultAuthority, false, false), meta(TOKEN_PROGRAM, false, false),
    ],
  });
}

/** withdraw_collateral(amount: u64, collateral: u8) — 11 accounts. From the program's vault to the wallet's own account. */
export function hubbleWithdrawIx(e: HubbleExpectation, c: HubbleCollateralExpectation): TransactionInstruction {
  const w = e.walletPublicKey;
  return new TransactionInstruction({
    programId: pk(HUBBLE_PROGRAM_ID),
    data: Buffer.concat([Buffer.from(HUBBLE_IX.withdrawCollateral, "hex"), u64(c.raw), Buffer.from([c.index])]),
    keys: [
      meta(w, true, true), meta(e.market, false, true), meta(e.globalConfig, false, false), meta(e.borrowingVaults, false, false),
      meta(e.metadata, false, true), meta(c.vault, false, true), meta(e.collateralVaultsAuthority, false, false),
      meta(ata(w, c.mint), false, true), meta(e.scopePrices, false, false), meta(SYSTEM_PROGRAM, false, false), meta(TOKEN_PROGRAM, false, false),
    ],
  });
}

/** psm_mint(amount: u64) — 12 accounts. USDC from the wallet's own USDC account in, USDH to its own USDH account out. */
export function hubblePsmMintIx(wallet: string, p: HubblePsmExpectation): TransactionInstruction {
  return new TransactionInstruction({
    programId: pk(HUBBLE_PROGRAM_ID),
    data: Buffer.concat([Buffer.from(HUBBLE_IX.psmMint, "hex"), u64(p.amountRaw)]),
    keys: [
      meta(wallet, true, false), meta(p.market, false, false), meta(p.globalConfig, false, false), meta(p.reserve, false, true),
      meta(p.vault, false, true), meta(ata(wallet, USDH_MINT), false, true), meta(USDH_MINT, false, true), meta(p.usdhMintAuthority, false, false),
      meta(p.treasuryVaultOtherStable, false, true), meta(ata(wallet, USDC_MINT), false, true), meta(USDC_MINT, false, false), meta(TOKEN_PROGRAM, false, false),
    ],
  });
}

/** Compute units a plan asks for: Hubble's own full exit used about 77k; a conversion and more tokens add to it. */
export const HUBBLE_COMPUTE_UNITS = 400_000;
/** Priority fee (micro-lamports per unit): 400k units × 20,000 = 8,000 lamports on top of the 5,000 base fee. */
export const HUBBLE_PRIORITY_MICRO_LAMPORTS = 20_000n;

/**
 * PURE. The whole plan's instructions, in order, from the expectation:
 *   compute budget ×2 → the wallet's own token accounts (idempotent) → [wrap SOL account: sync] →
 *   [psm_mint] → [repay_loan] → withdraw_collateral × each token → [close wrapped SOL back to the wallet].
 */
export function hubblePlanInstructions(e: HubbleExpectation): TransactionInstruction[] {
  const w = e.walletPublicKey;
  const ixs: TransactionInstruction[] = [hubbleComputeLimitIx(HUBBLE_COMPUTE_UNITS), hubbleComputePriceIx(HUBBLE_PRIORITY_MICRO_LAMPORTS)];
  const hasSol = e.collateral.some((c) => c.mint === WSOL_MINT);
  if (e.repayRaw != null) {
    if (e.psm) ixs.push(hubbleCreateAtaIx(w, USDH_MINT));
  }
  for (const c of e.collateral) ixs.push(hubbleCreateAtaIx(w, c.mint));
  if (hasSol) ixs.push(hubbleSyncNativeIx(w));
  if (e.psm) ixs.push(hubblePsmMintIx(w, e.psm));
  if (e.repayRaw != null) ixs.push(hubbleRepayIx(e, e.repayRaw));
  for (const c of e.collateral) ixs.push(hubbleWithdrawIx(e, c));
  if (hasSol) ixs.push(hubbleCloseWsolIx(w));
  return ixs;
}
