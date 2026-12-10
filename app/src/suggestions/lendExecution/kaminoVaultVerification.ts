/**
 * kaminoVaultVerification — the rule set a Kamino Vault (Kamino Earn) USDC deposit / withdraw transaction must pass
 * before it is offered to a wallet. PURE: no network, no RPC. It runs on the server before a plan is offered and
 * in the browser before the wallet is asked to sign, on the same bytes.
 *
 * ANY KAMINO USDC VAULT THE WALLET ALREADY HOLDS (Ashot, 2026-12-10, "option 1"). A vault is a KaminoVaultIdentity:
 * its token vault, authority and share mint are its own program-derived addresses (derived here from the vault's
 * address, never taken from anyone); its farm and lookup table are what the vault's own on-chain state names.
 *   • The SERVER reads the vault's state from the chain (parseKaminoVaultState): a Kamino vault, of USDC, 6
 *     decimals, the classic Token program, every stored address equal to the derived one.
 *   • The BROWSER has no RPC. It derives the same addresses from the vault's address and takes the farm and the
 *     lookup table from the plan — the one thing it trusts the server for. Every account the farm steps use is
 *     then derived from that farm, and the simulation the server ran judged the whole effect.
 * Verified 2026-12-10: the layout holds for all 116 Kamino USDC vaults (64 with no farm, 7 with no lookup table).
 *
 * WHAT KAMINO'S OWN APP SENDS, and so what is accepted here:
 *   deposit  — open the wallet's share account if missing · Vault `deposit` (USDC amount) · open the wallet's
 *              farm account if missing · Farm `stake` (every share in the wallet's share account) — farm steps
 *              only for a vault that has a farm
 *   withdraw — open the share account if missing · Farm `unstake` · Farm `withdrawUnstakedDeposits` (both only
 *              when shares are staked) · open the USDC account if missing · Vault `withdraw` or
 *              `withdrawFromAvailable` (SHARE amount) · close the emptied share account (everything only)
 *
 * WHAT IS ESTABLISHED: the only signer is the wallet; every instruction is one of the kinds above, on THIS vault
 * and ITS farm, with the wallet's OWN USDC account, share account and farm account in the positions that pay and
 * receive; a deposit carries exactly the amount shown; the wallet's accounts appear nowhere else.
 * WHAT IS NOT: what the transaction does when it runs — a withdrawal names SHARES, so its USDC value, like the
 * shares a deposit credits, is established by simulation (kaminoVaultPlanVerification, server side).
 *
 * NO RPC, SO THE ACCOUNTS THAT MATTER ARE STATIC (kaminoVaultStaticAccounts). The reserves a vault lends to change
 * with its allocation; they come from the vault's lookup table and are not checked by address — only that none of
 * them is the wallet's.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey } from "@solana/web3.js";
import { associatedTokenAddress } from "../swapExecution/executionVerification";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT,
  KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE,
  KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES,
  LEND_WITHDRAW_ALL,
  U64_MAX,
  decodeKaminoLendTransaction,
  type LendExpectation,
  type LendInstruction,
} from "./kaminoLendVerification";

export const KAMINO_VAULT_VERIFICATION_VERSION = "kamino_vault_verification_2.0.0" as const;

const hex = (bytes: Uint8Array, from = 0, to = bytes.length): string =>
  Array.from(bytes.slice(from, to)).map((b) => b.toString(16).padStart(2, "0")).join("");
function uintLe(bytes: Uint8Array, offset: number, size: number): bigint | null {
  if (bytes.length < offset + size) return null;
  let v = 0n;
  for (let i = size - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[offset + i]);
  return v;
}


export const KAMINO_VAULT_PROGRAM_ID = "KvauGMspG5k6rtzrqqn7WNn3oZdyKqLKwK2XWQ8FLjd" as const;
export const KAMINO_FARMS_PROGRAM_ID = "FarmsPZpWu9i7Kky8tPN37rs2TpmMrAZrC7S7vJa91Hr" as const;
export const KAMINO_VAULT_KLEND_PROGRAM_ID = "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD" as const;
export const KAMINO_VAULT_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as const;
export const KAMINO_VAULT_SYSTEM_PROGRAM_ID = "11111111111111111111111111111111" as const;
export const KAMINO_VAULT_RENT_SYSVAR_ID = "SysvarRent111111111111111111111111111111111" as const;
export const KAMINO_VAULT_INSTRUCTIONS_SYSVAR_ID = "Sysvar1nstructions1111111111111111111111111" as const;

export const KAMINO_VAULT_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as const;
/** PDA ["global_config"] of the vault program — one for every vault. */
export const KAMINO_VAULT_GLOBAL_CONFIG = "BKyTcUe6daNG8HbgBix2ugdRHbykG2dK9hPBBqhUyoEX" as const;
/** PDA ["__event_authority"] of the vault program — one for every vault. */
export const KAMINO_VAULT_EVENT_AUTHORITY = "24tHwQyJJ9akVXxnvkekGfAoeUJXXS7mE6kQNioNySsK" as const;
/** The default key: what a vault's state holds where it has no farm or no lookup table. */
const NO_ADDRESS = "11111111111111111111111111111111";

/**
 * The Steakhouse USDC vault and its farm — the vault the captured test data is for, and the Portfolio's one vetted
 * vault. Read from Kamino's instructions and re-derived from the chain, 2026-12-10. NOT a limit: any USDC vault
 * the wallet holds is accepted (KaminoVaultIdentity).
 */
export const KAMINO_VAULT_STEAKHOUSE_USDC = {
  vaultState: "HDsayqAsDWy3QvANGqh2yNraqcD8Fnjgh73Mhb3WRS5E",
  /** USDC. */
  tokenMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  tokenDecimals: 6,
  /** PDA ["token_vault", vault]. */
  tokenVault: "CKTEDx5z19CntAB9B66AxuS98S1NuCgMvfpsew7TQwi",
  /** PDA ["authority", vault]. */
  baseVaultAuthority: "AyY6VCkHfTWdFs7SqBbu6AnCqLUhgzVHBzW3WcJu5Jc8",
  /** PDA ["shares", vault]. */
  sharesMint: "7D8C5pDFxug58L9zkwK7bCiDg4kD4AygzbcZUmf5usHS",
  sharesDecimals: 6,
  globalConfig: KAMINO_VAULT_GLOBAL_CONFIG,
  eventAuthority: KAMINO_VAULT_EVENT_AUTHORITY,
  /** The vault's farm (VaultState.vaultFarm), where shares are staked. */
  farmState: "9FVjHqduhDPMVqvu3cXiEBjU6nvxvGdCCLRwd9WpVRZj",
  /** PDA ["fvault", farm, share mint] of the farms program. */
  farmVault: "CRsf9nPkGBUT1HDytxfoYe3PBa5CZc9Nsh9a5aoBbGnb",
  /** PDA ["authority", farm] of the farms program. */
  farmVaultsAuthority: "45AYN1NotDSbptLmfPrV31nrbZktJ6DLJKBxQbJMBxYg",
  /** The vault's own lookup table (VaultState.vaultLookupTable) — the only table a transaction may use. */
  lookupTable: "9p2oT9J6BojHigd3V5qXzrwsQf4dtgMgLxtrzLVR3rwu",
} as const;

/** Instruction kinds, by 8-byte discriminator (hex). Read from Kamino's instructions and real transactions, 2026-12-10. */
export const KAMINO_VAULT_INSTRUCTION = {
  /** Vault `deposit` — discriminator + u64 USDC (the most it may take). */
  deposit: "f223c68952e1f2b6",
  /** Vault `withdraw` — discriminator + u64 SHARES; redeems from a reserve when the idle USDC is not enough. */
  withdraw: "b712469c946da122",
  /** Vault `withdrawFromAvailable` — discriminator + u64 SHARES; paid from the vault's idle USDC. */
  withdrawFromAvailable: "1383709baadc2239",
  /** Farm `initializeUser` — opens the wallet's account with the vault's farm. */
  farmInitializeUser: "6f11b9fa3c7a26fe",
  /** Farm `stake` — discriminator + u64 shares (u64::MAX = every share in the wallet's share account). */
  farmStake: "ceb0ca12c8d1b36c",
  /** Farm `unstake` — discriminator + u128 shares scaled by 1e18. */
  farmUnstake: "5a5f6b2acd7c32e1",
  /** Farm `withdrawUnstakedDeposits` — moves the unstaked shares back to the wallet's share account. */
  farmWithdrawUnstaked: "2466bb31dc248443",
} as const;

/** The farm scales a stake by this (its `Decimal`). */
export const KAMINO_FARM_STAKE_SCALE = 1_000_000_000_000_000_000n;
/**
 * Where things sit in a vault's state (VaultState, klend-sdk 9.1.2 codegen; verified on all 116 USDC vaults, 2026-12-10).
 * Offsets include the 8-byte account discriminator.
 */
export const KAMINO_VAULT_STATE = {
  discriminator: "e4c452a562d2eb98",
  size: 62_552,
  baseVaultAuthority: 40,
  tokenMint: 80,
  tokenMintDecimals: 112,
  tokenVault: 120,
  tokenProgram: 152,
  sharesMint: 184,
  sharesMintDecimals: 216,
  vaultLookupTable: 58_568,
  vaultFarm: 58_600,
} as const;

/** Where the staked amount sits in the wallet's farm account (UserState.activeStakeScaled, u128), and that account's size. */
export const KAMINO_FARM_USER_STATE = { activeStakeScaledOffset: 408, size: 920, farmStateOffset: 16, ownerOffset: 48 } as const;

/** Top-level programs a vault transaction may invoke. Token is here for ONE instruction: closing the emptied share account. */
/** The most vault instructions one withdrawal may be split into (Kamino split one into 2, 2026-12-10). */
export const KAMINO_VAULT_MAX_WITHDRAW_PARTS = 4;

export const KAMINO_VAULT_ALLOWED_PROGRAM_IDS: readonly string[] = [
  COMPUTE_BUDGET_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  KAMINO_VAULT_PROGRAM_ID,
  KAMINO_FARMS_PROGRAM_ID,
  KAMINO_VAULT_TOKEN_PROGRAM_ID,
] as const;

/** One Kamino USDC vault: what the rule set binds a transaction to. */
export interface KaminoVaultIdentity {
  vaultState: string;
  /** PDA ["token_vault", vault]. */
  tokenVault: string;
  /** PDA ["authority", vault]. */
  baseVaultAuthority: string;
  /** PDA ["shares", vault]. */
  sharesMint: string;
  /** The vault's farm, where shares are staked — with the farm's own derived accounts. null: the vault has none. */
  farm: { state: string; vault: string; authority: string } | null;
  /** The vault's own lookup table. null: it has none, and a transaction may then use no table. */
  lookupTable: string | null;
}

const isKey = (s: string): boolean => {
  try { return new PublicKey(s).toBase58() === s; } catch { return false; }
};
const pda = (seeds: Array<Buffer | Uint8Array>, program: string): string =>
  PublicKey.findProgramAddressSync(seeds, new PublicKey(program))[0].toBase58();

/**
 * PURE. A vault's identity from its address alone, plus the farm and lookup table its state names (null = none).
 * Every other address is derived. null when any input is not an address.
 */
export function deriveKaminoVaultIdentity(vaultAddress: string, farmState: string | null, lookupTable: string | null): KaminoVaultIdentity | null {
  if (!isKey(vaultAddress) || (farmState != null && !isKey(farmState)) || (lookupTable != null && !isKey(lookupTable))) return null;
  if (farmState === NO_ADDRESS || lookupTable === NO_ADDRESS || farmState === vaultAddress) return null;
  try {
    const v = new PublicKey(vaultAddress).toBuffer();
    const sharesMint = pda([Buffer.from("shares"), v], KAMINO_VAULT_PROGRAM_ID);
    return {
      vaultState: vaultAddress,
      tokenVault: pda([Buffer.from("token_vault"), v], KAMINO_VAULT_PROGRAM_ID),
      baseVaultAuthority: pda([Buffer.from("authority"), v], KAMINO_VAULT_PROGRAM_ID),
      sharesMint,
      farm: farmState == null ? null : {
        state: farmState,
        vault: pda([Buffer.from("fvault"), new PublicKey(farmState).toBuffer(), new PublicKey(sharesMint).toBuffer()], KAMINO_FARMS_PROGRAM_ID),
        authority: pda([Buffer.from("authority"), new PublicKey(farmState).toBuffer()], KAMINO_FARMS_PROGRAM_ID),
      },
      lookupTable,
    };
  } catch {
    return null;
  }
}

export type KaminoVaultStateFailure = "not_a_vault" | "not_usdc" | "unexpected_layout";

/**
 * PURE. A vault's identity from its on-chain account — what the SERVER binds a plan to. Refused unless the account
 * is the vault program's, of the vault layout, holds USDC (6 decimals, classic Token program), issues 6-decimal
 * shares, and every address it stores is the one derived from its own address.
 */
export function parseKaminoVaultState(vaultAddress: string, account: { owner: string; data: Uint8Array } | null):
  | { ok: true; identity: KaminoVaultIdentity }
  | { ok: false; reason: KaminoVaultStateFailure } {
  const L = KAMINO_VAULT_STATE;
  if (account == null || account.owner !== KAMINO_VAULT_PROGRAM_ID) return { ok: false, reason: "not_a_vault" };
  const d = account.data;
  if (d.length !== L.size || hex(d, 0, 8) !== L.discriminator) return { ok: false, reason: "not_a_vault" };
  const key = (o: number): string => new PublicKey(d.slice(o, o + 32)).toBase58();
  if (key(L.tokenMint) !== KAMINO_VAULT_USDC_MINT || uintLe(d, L.tokenMintDecimals, 8) !== 6n || key(L.tokenProgram) !== KAMINO_VAULT_TOKEN_PROGRAM_ID) {
    return { ok: false, reason: "not_usdc" };
  }
  const farm = key(L.vaultFarm);
  const table = key(L.vaultLookupTable);
  const identity = deriveKaminoVaultIdentity(vaultAddress, farm === NO_ADDRESS ? null : farm, table === NO_ADDRESS ? null : table);
  if (identity == null || uintLe(d, L.sharesMintDecimals, 8) !== 6n || key(L.sharesMint) !== identity.sharesMint ||
    key(L.tokenVault) !== identity.tokenVault || key(L.baseVaultAuthority) !== identity.baseVaultAuthority) {
    return { ok: false, reason: "unexpected_layout" };
  }
  return { ok: true, identity };
}

/** The Steakhouse vault's identity — for its row, its captured test data and the docs. */
export const STEAKHOUSE_VAULT_IDENTITY: KaminoVaultIdentity = deriveKaminoVaultIdentity(
  KAMINO_VAULT_STEAKHOUSE_USDC.vaultState, KAMINO_VAULT_STEAKHOUSE_USDC.farmState, KAMINO_VAULT_STEAKHOUSE_USDC.lookupTable,
) as KaminoVaultIdentity;

export interface KaminoVaultWalletAccounts {
  /** The wallet's USDC token account. */
  usdcAccount: string;
  /** The wallet's vault-share token account. */
  shareAccount: string;
  /** The wallet's account with the vault's farm — PDA ["user", farm, wallet]. null: the vault has no farm. */
  farmUserState: string | null;
}

export function kaminoVaultWalletAccounts(walletBase58: string, vault: KaminoVaultIdentity): KaminoVaultWalletAccounts | null {
  const usdcAccount = associatedTokenAddress(walletBase58, KAMINO_VAULT_USDC_MINT);
  const shareAccount = associatedTokenAddress(walletBase58, vault.sharesMint);
  if (usdcAccount == null || shareAccount == null) return null;
  try {
    const farmUserState = vault.farm == null ? null
      : pda([Buffer.from("user"), new PublicKey(vault.farm.state).toBuffer(), new PublicKey(walletBase58).toBuffer()], KAMINO_FARMS_PROGRAM_ID);
    return { usdcAccount, shareAccount, farmUserState };
  } catch {
    return null;
  }
}

/** The accounts this file checks by address. The server keeps exactly these static when it compiles the transaction. */
export function kaminoVaultStaticAccounts(walletBase58: string, vault: KaminoVaultIdentity): string[] | null {
  const own = kaminoVaultWalletAccounts(walletBase58, vault);
  if (own == null) return null;
  return [
    vault.vaultState, KAMINO_VAULT_USDC_MINT, vault.tokenVault, vault.baseVaultAuthority, vault.sharesMint, KAMINO_VAULT_GLOBAL_CONFIG, KAMINO_VAULT_EVENT_AUTHORITY,
    ...(vault.farm ? [vault.farm.state, vault.farm.vault, vault.farm.authority] : []),
    own.usdcAccount, own.shareAccount, ...(own.farmUserState ? [own.farmUserState] : []),
    // Named as plain accounts inside instructions, so the compiler would otherwise load them from the table.
    KAMINO_VAULT_KLEND_PROGRAM_ID, KAMINO_VAULT_TOKEN_PROGRAM_ID, KAMINO_VAULT_SYSTEM_PROGRAM_ID, KAMINO_VAULT_RENT_SYSVAR_ID,
    KAMINO_VAULT_PROGRAM_ID, KAMINO_FARMS_PROGRAM_ID,
  ];
}

/**
 * One vault share has been worth at least 1 USDC since the vault opened and only appreciates while the vault takes
 * no loss. So a withdrawal of N USDC never needs more than N shares; anything above is a larger withdrawal than
 * the one shown. (If the vault ever took a loss deep enough to price a share under 1 USDC, stated withdrawals
 * would be refused here — closed, not open — and "everything" would still work.)
 */
export function maxVaultSharesRawFor(usdcAmountRaw: bigint): bigint {
  return usdcAmountRaw;
}

export type KaminoVaultStructuralFailure =
  | "undecodable" | "not_versioned" | "signer_mismatch" | "program_not_allowed"
  | "compute_budget_not_recognized" | "compute_budget_too_high" | "token_account_setup_mismatch"
  | "lookup_table_not_allowed" | "vault_mismatch" | "farm_instruction_not_allowed" | "farm_instruction_malformed"
  | "vault_instruction_not_allowed" | "vault_instruction_malformed" | "close_account_mismatch"
  | "account_mismatch" | "wallet_account_out_of_place" | "action_count" | "sequence" | "amount_mismatch" | "amount_out_of_bounds";

export type KaminoVaultStructuralResult =
  | {
      ok: true;
      /** The transaction opens the wallet's account with the vault's farm (rent, paid once). */
      opensFarmAccount: boolean;
      /** Withdraw only: the shares the vault instructions burn, all parts together (u64::MAX: everything, by the sentinel). */
      sharesRaw: string | null;
    }
  | { ok: false; reason: KaminoVaultStructuralFailure; detail: string | null };

const fail = (reason: KaminoVaultStructuralFailure, detail: string | null = null): KaminoVaultStructuralResult => ({ ok: false, reason, detail });

/** The rule set, on a normalized instruction list. Used on Kamino's own instructions and on the compiled transaction. */
export function verifyKaminoVaultInstructions(instructions: LendInstruction[], expectation: LendExpectation, vault: KaminoVaultIdentity): KaminoVaultStructuralResult {
  const wallet = expectation.walletPublicKey;
  const F = vault.farm;
  const withdrawAll = expectation.kind === "withdraw" && expectation.amountRaw === LEND_WITHDRAW_ALL;
  if (!withdrawAll && !/^[1-9][0-9]*$/.test(expectation.amountRaw)) return fail("amount_mismatch", "expected_amount_invalid");
  const expectedAmount = withdrawAll ? 0n : BigInt(expectation.amountRaw);
  const own = kaminoVaultWalletAccounts(wallet, vault);
  if (own == null) return fail("signer_mismatch", "wallet_invalid");
  const ownAccounts = [wallet, own.usdcAccount, own.shareAccount, ...(own.farmUserState ? [own.farmUserState] : [])];

  /** True only when the position is RESOLVED and equal. A table-loaded (null) address never matches. */
  const is = (ix: LendInstruction, index: number, address: string): boolean => ix.accounts[index]?.address === address;
  /** Every account from `from` on is someone else's: not the wallet, not one of its three accounts, not a signer. */
  const restIsForeign = (ix: LendInstruction, from: number, allowedAt: Record<number, string> = {}): boolean =>
    ix.accounts.every((a, i) => i < from || allowedAt[i] === a.address || (!a.signer && (a.address == null || !ownAccounts.includes(a.address))));

  for (const ix of instructions) {
    for (const account of ix.accounts) {
      if (account.signer && account.address !== wallet) return fail("signer_mismatch", "foreign_signer");
    }
  }

  let unitLimitSeen = false;
  let unitPriceSeen = false;
  let loadedDataLimitSeen = false;
  const seen = { deposit: 0, withdraw: 0, farmInit: 0, farmStake: 0, farmUnstake: 0, farmWithdrawUnstaked: 0, close: 0, shareAccountSetup: 0, usdcAccountSetup: 0 };
  /** Position of each step in the list, for the order checks at the end. */
  const at: Partial<Record<keyof typeof seen, number>> = {};
  let sharesRaw: bigint | null = null;
  let unstakeScaled: bigint | null = null;
  /**
   * A withdrawal may come as SEVERAL vault instructions (2026-12-10, seen on Kamino Private Credit USDC): when no one
   * reserve can pay it, Kamino splits it, each with its own share amount. Up to KAMINO_VAULT_MAX_WITHDRAW_PARTS.
   */
  const withdrawAmounts: bigint[] = [];
  let firstWithdrawAt: number | null = null;

  for (let position = 0; position < instructions.length; position++) {
    const ix = instructions[position];
    const mark = (step: keyof typeof seen) => { seen[step] += 1; at[step] = position; };
    if (!KAMINO_VAULT_ALLOWED_PROGRAM_IDS.includes(ix.programId)) return fail("program_not_allowed", ix.programId);

    if (ix.programId === COMPUTE_BUDGET_PROGRAM_ID) {
      const tag = ix.data[0];
      if (tag === 2 && ix.data.length === 5 && !unitLimitSeen) {
        unitLimitSeen = true;
        if (Number(uintLe(ix.data, 1, 4) ?? U64_MAX) > KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT) return fail("compute_budget_too_high", "unit_limit");
      } else if (tag === 3 && ix.data.length === 9 && !unitPriceSeen) {
        unitPriceSeen = true;
        if ((uintLe(ix.data, 1, 8) ?? U64_MAX) > BigInt(KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE)) return fail("compute_budget_too_high", "unit_price");
      } else if (tag === 4 && ix.data.length === 5 && !loadedDataLimitSeen) {
        loadedDataLimitSeen = true;
        const bytes = Number(uintLe(ix.data, 1, 4) ?? 0n);
        if (!(bytes > 0) || bytes > KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES) return fail("compute_budget_too_high", "loaded_data_limit");
      } else {
        return fail("compute_budget_not_recognized", String(tag));
      }
      continue;
    }

    if (ix.programId === ASSOCIATED_TOKEN_PROGRAM_ID) {
      // Only "create if missing", paid for by the wallet, for the wallet's own share account or USDC account.
      const shaped = ix.data.length === 1 && ix.data[0] === 1 && ix.accounts.length === 6 && is(ix, 0, wallet) && is(ix, 2, wallet) &&
        is(ix, 4, KAMINO_VAULT_SYSTEM_PROGRAM_ID) && is(ix, 5, KAMINO_VAULT_TOKEN_PROGRAM_ID);
      if (shaped && is(ix, 1, own.shareAccount) && is(ix, 3, vault.sharesMint)) { mark("shareAccountSetup"); continue; }
      if (shaped && is(ix, 1, own.usdcAccount) && is(ix, 3, KAMINO_VAULT_USDC_MINT)) { mark("usdcAccountSetup"); continue; }
      return fail("token_account_setup_mismatch");
    }

    if (ix.programId === KAMINO_VAULT_TOKEN_PROGRAM_ID) {
      // ONE Token instruction exists here: close the wallet's own share account, its rent back to the wallet.
      const ok = ix.data.length === 1 && ix.data[0] === 9 && ix.accounts.length === 3 &&
        is(ix, 0, own.shareAccount) && is(ix, 1, wallet) && is(ix, 2, wallet);
      if (!ok) return fail("close_account_mismatch");
      mark("close");
      continue;
    }

    if (ix.data.length < 8) return fail(ix.programId === KAMINO_FARMS_PROGRAM_ID ? "farm_instruction_malformed" : "vault_instruction_malformed", "short");
    const kind = hex(ix.data, 0, 8);

    if (ix.programId === KAMINO_FARMS_PROGRAM_ID) {
      // A vault with no farm has no farm steps at all.
      if (F == null || own.farmUserState == null) return fail("farm_instruction_not_allowed", "vault_has_no_farm");
      if (kind === KAMINO_VAULT_INSTRUCTION.farmInitializeUser) {
        // authority, payer, owner and delegatee are all the wallet; the account opened is the wallet's own, with the vault's farm.
        const ok = ix.data.length === 8 && ix.accounts.length === 8 && is(ix, 0, wallet) && is(ix, 1, wallet) && is(ix, 2, wallet) && is(ix, 3, wallet) &&
          is(ix, 4, own.farmUserState) && is(ix, 5, F.state) && is(ix, 6, KAMINO_VAULT_SYSTEM_PROGRAM_ID) && is(ix, 7, KAMINO_VAULT_RENT_SYSVAR_ID);
        if (!ok) return fail("farm_instruction_malformed", "initialize_user");
        mark("farmInit");
        continue;
      }
      if (kind === KAMINO_VAULT_INSTRUCTION.farmStake) {
        // Every share in the wallet's share account, into the wallet's own farm account. Never a stated part.
        const ok = ix.data.length === 16 && uintLe(ix.data, 8, 8) === U64_MAX && ix.accounts.length === 8 && is(ix, 0, wallet) &&
          is(ix, 1, own.farmUserState) && is(ix, 2, F.state) && is(ix, 3, F.vault) && is(ix, 4, own.shareAccount) &&
          is(ix, 5, vault.sharesMint) && is(ix, 6, KAMINO_FARMS_PROGRAM_ID) && is(ix, 7, KAMINO_VAULT_TOKEN_PROGRAM_ID);
        if (!ok) return fail("farm_instruction_malformed", "stake");
        mark("farmStake");
        continue;
      }
      if (kind === KAMINO_VAULT_INSTRUCTION.farmUnstake) {
        const scaled = uintLe(ix.data, 8, 16);
        const ok = ix.data.length === 24 && scaled != null && scaled > 0n && ix.accounts.length === 4 && is(ix, 0, wallet) &&
          is(ix, 1, own.farmUserState) && is(ix, 2, F.state) && is(ix, 3, KAMINO_FARMS_PROGRAM_ID);
        if (!ok) return fail("farm_instruction_malformed", "unstake");
        unstakeScaled = scaled;
        mark("farmUnstake");
        continue;
      }
      if (kind === KAMINO_VAULT_INSTRUCTION.farmWithdrawUnstaked) {
        // The unstaked shares can only go to the wallet's own share account.
        const ok = ix.data.length === 8 && ix.accounts.length === 7 && is(ix, 0, wallet) && is(ix, 1, own.farmUserState) && is(ix, 2, F.state) &&
          is(ix, 3, own.shareAccount) && is(ix, 4, F.vault) && is(ix, 5, F.authority) && is(ix, 6, KAMINO_VAULT_TOKEN_PROGRAM_ID);
        if (!ok) return fail("farm_instruction_malformed", "withdraw_unstaked");
        mark("farmWithdrawUnstaked");
        continue;
      }
      return fail("farm_instruction_not_allowed", kind);
    }

    // Kamino Vault.
    const amount = uintLe(ix.data, 8, 8);
    if (kind === KAMINO_VAULT_INSTRUCTION.deposit) {
      if (expectation.kind !== "deposit") return fail("vault_instruction_not_allowed", "deposit");
      if (ix.data.length !== 16 || amount == null) return fail("vault_instruction_malformed", "deposit");
      // user · vault · token vault · USDC mint · vault authority · share mint · the wallet's USDC account (pays) ·
      // the wallet's share account (receives) · Kamino Lend · Token · Token · event authority · the vault program,
      // then the reserves the vault lends to and their markets — none of them the wallet's.
      const bound = ix.accounts.length >= 13 && ix.accounts.length <= 13 + 50 && ix.accounts[0]?.signer === true &&
        is(ix, 0, wallet) && is(ix, 2, vault.tokenVault) && is(ix, 3, KAMINO_VAULT_USDC_MINT) && is(ix, 4, vault.baseVaultAuthority) &&
        is(ix, 5, vault.sharesMint) && is(ix, 6, own.usdcAccount) && is(ix, 7, own.shareAccount) && is(ix, 8, KAMINO_VAULT_KLEND_PROGRAM_ID) &&
        is(ix, 9, KAMINO_VAULT_TOKEN_PROGRAM_ID) && is(ix, 10, KAMINO_VAULT_TOKEN_PROGRAM_ID) && is(ix, 11, KAMINO_VAULT_EVENT_AUTHORITY) && is(ix, 12, KAMINO_VAULT_PROGRAM_ID);
      if (ix.accounts.length >= 2 && !is(ix, 1, vault.vaultState)) return fail("vault_mismatch", "deposit");
      if (!bound) return fail("account_mismatch", "deposit");
      if (!restIsForeign(ix, 13)) return fail("wallet_account_out_of_place", "deposit");
      if (amount !== expectedAmount) return fail("amount_mismatch", `${amount}`);
      mark("deposit");
      continue;
    }
    if (kind === KAMINO_VAULT_INSTRUCTION.withdraw || kind === KAMINO_VAULT_INSTRUCTION.withdrawFromAvailable) {
      if (expectation.kind !== "withdraw") return fail("vault_instruction_not_allowed", "withdraw");
      if (ix.data.length !== 16 || amount == null) return fail("vault_instruction_malformed", "withdraw");
      // user · vault · global config · token vault · vault authority · the wallet's USDC account (receives) · USDC mint ·
      // the wallet's share account (burned from) · share mint · Token · Token · Kamino Lend · event authority · the vault program.
      const bound = ix.accounts.length >= 14 && ix.accounts.length <= 25 + 50 && ix.accounts[0]?.signer === true &&
        is(ix, 0, wallet) && is(ix, 2, KAMINO_VAULT_GLOBAL_CONFIG) && is(ix, 3, vault.tokenVault) && is(ix, 4, vault.baseVaultAuthority) &&
        is(ix, 5, own.usdcAccount) && is(ix, 6, KAMINO_VAULT_USDC_MINT) && is(ix, 7, own.shareAccount) && is(ix, 8, vault.sharesMint) &&
        is(ix, 9, KAMINO_VAULT_TOKEN_PROGRAM_ID) && is(ix, 10, KAMINO_VAULT_TOKEN_PROGRAM_ID) && is(ix, 11, KAMINO_VAULT_KLEND_PROGRAM_ID) &&
        is(ix, 12, KAMINO_VAULT_EVENT_AUTHORITY) && is(ix, 13, KAMINO_VAULT_PROGRAM_ID);
      if (ix.accounts.length >= 2 && !is(ix, 1, vault.vaultState)) return fail("vault_mismatch", "withdraw");
      if (!bound) return fail("account_mismatch", "withdraw");
      if (kind === KAMINO_VAULT_INSTRUCTION.withdraw) {
        // The reserve it redeems from follows: the vault again, six reserve accounts, Token, the instructions sysvar,
        // the event authority and the program.
        const reserveSide = ix.accounts.length >= 25 && is(ix, 14, vault.vaultState) && is(ix, 23, KAMINO_VAULT_EVENT_AUTHORITY) && is(ix, 24, KAMINO_VAULT_PROGRAM_ID);
        if (!reserveSide) return fail("account_mismatch", "withdraw_reserve");
      }
      if (!restIsForeign(ix, 14)) return fail("wallet_account_out_of_place", "withdraw");
      if (amount <= 0n) return fail("amount_out_of_bounds", "zero");
      withdrawAmounts.push(amount);
      if (at.withdraw == null) firstWithdrawAt = position;
      mark("withdraw");
      continue;
    }
    return fail("vault_instruction_not_allowed", kind);
  }

  // One action of the kind asked for: one deposit, or one withdrawal in up to four parts. Each supporting step at most
  // once, and only beside the action it serves.
  if (expectation.kind === "deposit" ? seen.deposit !== 1 || seen.withdraw !== 0 : seen.deposit !== 0 || seen.withdraw < 1 || seen.withdraw > KAMINO_VAULT_MAX_WITHDRAW_PARTS) {
    return fail("action_count", String(seen.deposit + seen.withdraw));
  }
  if (Object.entries(seen).some(([step, n]) => step !== "withdraw" && n > 1)) return fail("sequence", "repeated");
  const before = (a: keyof typeof seen, b: keyof typeof seen): boolean => at[a] != null && at[b] != null && (at[a] as number) < (at[b] as number);
  if (expectation.kind === "withdraw") {
    // The parts must sit together: nothing between the first withdrawal and the last.
    if (firstWithdrawAt == null || (at.withdraw as number) - firstWithdrawAt + 1 !== withdrawAmounts.length) return fail("sequence", "withdraw_parts_apart");
    const sentinels = withdrawAmounts.filter((a) => a === U64_MAX).length;
    const total = withdrawAmounts.reduce((sum, a) => sum + a, 0n);
    if (sentinels > 0) {
      // "All of it" by the program's own sentinel: alone, and only when everything was asked for.
      if (!withdrawAll) return fail("amount_out_of_bounds", "sentinel");
      if (withdrawAmounts.length !== 1) return fail("amount_mismatch", "sentinel_in_parts");
      sharesRaw = U64_MAX;
    } else {
      // Stated amounts. For a stated withdrawal, all parts together are bounded by what was asked; for everything,
      // their sum is what the app's check binds to the shares the simulation saw leave.
      if (!withdrawAll && total > maxVaultSharesRawFor(expectedAmount)) return fail("amount_out_of_bounds", `${total}`);
      sharesRaw = total;
    }
  }
  if (expectation.kind === "deposit") {
    if (seen.farmUnstake + seen.farmWithdrawUnstaked + seen.close + seen.usdcAccountSetup > 0) return fail("sequence", "withdraw_step_on_deposit");
    // Staking follows the deposit; the farm account is opened only to stake into it, and before that.
    if (seen.farmStake === 1 && !before("deposit", "farmStake")) return fail("sequence", "stake_before_deposit");
    if (seen.farmInit === 1 && !(seen.farmStake === 1 && before("farmInit", "farmStake"))) return fail("sequence", "farm_account_without_stake");
  } else {
    if (seen.farmInit + seen.farmStake > 0) return fail("sequence", "deposit_step_on_withdraw");
    // Unstaking is two steps, both or neither, in order, before the withdrawal.
    if (seen.farmUnstake !== seen.farmWithdrawUnstaked) return fail("sequence", "unstake_incomplete");
    if (seen.farmUnstake === 1 && !(before("farmUnstake", "farmWithdrawUnstaked") && (at.farmWithdrawUnstaked as number) < (firstWithdrawAt as number))) return fail("sequence", "unstake_order");
    // A stated withdrawal unstakes no more than it withdraws (rounded up to a whole share).
    if (!withdrawAll && unstakeScaled != null && sharesRaw != null && unstakeScaled > sharesRaw * KAMINO_FARM_STAKE_SCALE + (KAMINO_FARM_STAKE_SCALE - 1n)) return fail("amount_out_of_bounds", "unstake");
    // The share account is closed only once it has been emptied: with a withdrawal of everything, after it.
    if (seen.close === 1 && !(withdrawAll && before("withdraw", "close"))) return fail("sequence", "close");
  }

  return { ok: true, opensFarmAccount: seen.farmInit === 1, sharesRaw: sharesRaw == null ? null : sharesRaw.toString() };
}

/** The rule set on transaction bytes. This is what the browser runs before asking the wallet to sign. */
export function verifyKaminoVaultTransaction(unsignedTransactionBase64: string, expectation: LendExpectation, vault: KaminoVaultIdentity): KaminoVaultStructuralResult {
  const decoded = decodeKaminoLendTransaction(unsignedTransactionBase64);
  if (!decoded.ok) return fail(decoded.reason);
  // Exactly one signature is asked for, and it is the wallet's — which also pays the fee.
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== expectation.walletPublicKey) return fail("signer_mismatch", "fee_payer");
  // No table but the vault's own — and none at all for a vault that has none.
  if (decoded.lookupTableAddresses.some((a) => a !== vault.lookupTable)) return fail("lookup_table_not_allowed");
  return verifyKaminoVaultInstructions(decoded.instructions, expectation, vault);
}
