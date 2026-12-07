/**
 * kaminoLendVerification — the rule set a Kamino deposit / withdraw transaction must pass before it is
 * offered to a wallet. PURE: no network, no RPC. It runs in two places on the same bytes — on the
 * server before a plan is offered, and in the browser before the wallet is asked to sign — so a plan
 * the server got wrong (or a server that was tampered with) is still stopped by the app.
 *
 * WHAT IS ESTABLISHED
 * -------------------
 *   • the only signer is the user's wallet;
 *   • every instruction belongs to a short allow-list of programs, and every Kamino instruction is one
 *     of a short allow-list of instruction kinds — a borrow, a transfer, or anything unrecognised fails;
 *   • there is EXACTLY ONE deposit (or withdraw), for the ONE approved USDC reserve of the ONE approved
 *     market, crediting the wallet's OWN Kamino account and using the wallet's OWN USDC account;
 *   • a deposit moves exactly the amount the user was shown.
 *
 * WHAT IS NOT ESTABLISHED HERE
 * ----------------------------
 * What the transaction DOES when it runs — that is the simulation's job (lendPlanVerification, server
 * side): USDC leaves or arrives by the stated amount and the SOL cost is inside its ceiling. A
 * withdrawal states its amount in the reserve's receipt units, not USDC, so its USDC value can only
 * be established by simulation; here it is bounded and bound to the right accounts.
 *
 * NO RPC, SO THE ACCOUNTS THAT MATTER ARE STATIC. A checker with no RPC cannot resolve an address
 * lookup table. The server therefore compiles the transaction with the accounts this file checks
 * kept as static keys (see KAMINO_LEND_STATIC_ACCOUNTS). A checked position that turns out to be
 * table-loaded is a failure, not a pass.
 */
import { Buffer } from "buffer"; // explicit: production's host app sets no global Buffer (2026-12-03)
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { POSITION_IDENTITY } from "../klendDirectLendingPosition";
import { associatedTokenAddress } from "../swapExecution/executionVerification";

export const KAMINO_LEND_VERIFICATION_VERSION = "kamino_lend_verification_1.0.0" as const;

export type LendActionKind = "deposit" | "withdraw";

/**
 * A withdrawal of the WHOLE position. The amount is not a number: the position grows every block, so
 * "everything" cannot be named as USDC in advance. On chain it is the program's own convention — a
 * receipt amount of u64::MAX means "all of it".
 */
export const LEND_WITHDRAW_ALL = "all" as const;
export const U64_MAX = 18_446_744_073_709_551_615n;

export const KAMINO_LEND_PROGRAM_ID = POSITION_IDENTITY.klendProgram;
export const COMPUTE_BUDGET_PROGRAM_ID = "ComputeBudget111111111111111111111111111111" as const;
export const ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as const;
export const ADDRESS_LOOKUP_TABLE_PROGRAM_ID = "AddressLookupTab1e1111111111111111111111111" as const;
/**
 * KAMINO'S PRICE ORACLE (Scope), 2026-12-07. Kamino's own app puts one Scope "RefreshPriceList" FIRST in a deposit, so
 * the reserve's price is fresh in the same transaction (seen in a real app.kamino.finance deposit). Ours did not —
 * the one difference left between our Kamino transaction and Kamino's own, and Phantom flags ours ("This dApp could
 * be malicious") while our staking passes on the same domain. Permissionless upkeep: it writes Scope's own price
 * accounts and nothing of the user's.
 */
export const SCOPE_PROGRAM_ID = "HFn8GnPADiny6XqUoWE8uRPPxb29ikn4yTuPa9MF2fWJ" as const;
/** The approved USDC reserve's price account (its tokenInfo.scopeConfiguration.priceFeed, read 2026-12-07). */
export const KAMINO_USDC_SCOPE_PRICES = "3t4JZcueEzTbVP6kLxXrL3VpWx45jDer4eqysweBchNH" as const;
export const SYSVAR_INSTRUCTIONS_ID = "Sysvar1nstructions1111111111111111111111111" as const;
/** Scope RefreshPriceList: 8-byte discriminator, then Vec<u16> of token ids. */
export const SCOPE_REFRESH_PRICE_LIST = "53bacf83cbfec682" as const;
/** At most this many token ids in the one refresh (a price chain and a TWAP chain are 4 each). */
export const SCOPE_REFRESH_MAX_TOKENS = 8;

/** Top-level programs a Kamino lend transaction may invoke. Nothing else — not System, not Token. */
export const KAMINO_LEND_ALLOWED_PROGRAM_IDS: readonly string[] = [
  COMPUTE_BUDGET_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  ADDRESS_LOOKUP_TABLE_PROGRAM_ID,
  KAMINO_LEND_PROGRAM_ID,
  SCOPE_PROGRAM_ID,
] as const;

/** Kamino instruction kinds, by their 8-byte discriminator (hex). Observed on real transactions 2026-11-28. */
export const KAMINO_LEND_INSTRUCTION = {
  refreshReserve: "02da8aeb4fc91966",
  refreshObligation: "218493e497c04859",
  /** First deposit only: the three that open a wallet's Kamino account. */
  initUserMetadata: "75a9b045c5170fa2",
  initObligation: "fb0ae74c1b0b9f60",
  initObligationFarmsForReserve: "883f0fbad398a8a4",
  /** DepositReserveLiquidityAndObligationCollateralV2 — discriminator + u64 USDC amount. */
  deposit: "d8e0bf1bcc9766af",
  /** WithdrawObligationCollateralAndRedeemReserveCollateralV2 — discriminator + u64 RECEIPT amount. */
  withdraw: "eb34779895c51407",
} as const;

/** Ceilings on what we will sign for compute. The price ceiling is a fee ceiling, not a tuning knob. */
export const KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT = 1_400_000;
/**
 * The network's ceiling on the account data one transaction may load (64 MiB). A Kamino deposit loads ~21.25 MB.
 * Our server now states this limit explicitly (2026-12-04), as Phantom asks of transactions it can simulate
 * without its "This dApp could be malicious" warning.
 */
export const KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES = 64 * 1024 * 1024;
export const KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE = 200_000;

export interface LendInstructionAccount {
  /** null = loaded from an address lookup table, which a checker with no RPC cannot resolve. */
  address: string | null;
  signer: boolean;
}
export interface LendInstruction {
  programId: string;
  data: Uint8Array;
  accounts: LendInstructionAccount[];
}

export interface LendExpectation {
  kind: LendActionKind;
  walletPublicKey: string;
  /** Deposit: the exact USDC amount (raw, 6 decimals) the instruction must carry. Withdraw: the USDC
   *  amount asked for — used only to bound the receipt amount, see maxReceiptRawFor — or
   *  LEND_WITHDRAW_ALL, where the instruction must carry exactly u64::MAX. */
  amountRaw: string;
}

export type LendStructuralFailure =
  | "undecodable"
  | "not_versioned"
  | "signer_mismatch"
  | "program_not_allowed"
  | "compute_budget_not_recognized"
  | "compute_budget_too_high"
  | "token_account_setup_mismatch"
  | "lookup_table_setup_mismatch"
  | "price_refresh_mismatch"
  | "klend_instruction_not_allowed"
  | "klend_instruction_malformed"
  | "account_setup_incomplete"
  | "account_mismatch"
  | "action_count"
  | "amount_mismatch"
  | "amount_out_of_bounds";

export type LendStructuralResult =
  | { ok: true; firstTimeSetup: boolean; /** Withdraw only: the receipt amount the instruction burns. */ receiptAmountRaw: string | null }
  | { ok: false; reason: LendStructuralFailure; detail: string | null };

const fail = (reason: LendStructuralFailure, detail: string | null = null): LendStructuralResult => ({ ok: false, reason, detail });
const hex = (bytes: Uint8Array, from = 0, to = bytes.length): string =>
  Array.from(bytes.slice(from, to)).map((b) => b.toString(16).padStart(2, "0")).join("");
function u64le(bytes: Uint8Array, offset: number): bigint | null {
  if (bytes.length < offset + 8) return null;
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(bytes[offset + i]);
  return v;
}
function u32le(bytes: Uint8Array, offset: number): number | null {
  if (bytes.length < offset + 4) return null;
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

/** The wallet's own Kamino account in the approved market ("vanilla" obligation: tag 0, id 0). */
export function kaminoObligationAddress(walletBase58: string, marketBase58: string = POSITION_IDENTITY.marketAddress): string | null {
  try {
    const zero = PublicKey.default.toBuffer();
    const [address] = PublicKey.findProgramAddressSync(
      [Buffer.from([0]), Buffer.from([0]), new PublicKey(walletBase58).toBuffer(), new PublicKey(marketBase58).toBuffer(), zero, zero],
      new PublicKey(KAMINO_LEND_PROGRAM_ID),
    );
    return address.toBase58();
  } catch {
    return null;
  }
}

/**
 * The accounts this file checks by address. The server keeps exactly these static when it compiles
 * the transaction, so they can be read back without an RPC.
 */
export function kaminoLendStaticAccounts(walletBase58: string): string[] | null {
  const obligation = kaminoObligationAddress(walletBase58);
  const usdcAccount = associatedTokenAddress(walletBase58, POSITION_IDENTITY.liquidityMint);
  if (obligation == null || usdcAccount == null) return null;
  return [
    POSITION_IDENTITY.marketAddress,
    POSITION_IDENTITY.reserveAddress,
    POSITION_IDENTITY.liquidityMint,
    POSITION_IDENTITY.cTokenMint,
    obligation,
    usdcAccount,
    // The price refresh's own checked accounts (2026-12-07).
    KAMINO_USDC_SCOPE_PRICES,
    SYSVAR_INSTRUCTIONS_ID,
  ];
}

/**
 * A withdrawal's instruction carries a RECEIPT amount. One receipt is always worth at least 1 USDC
 * (it only appreciates), so a withdrawal of N USDC never needs more than N receipt units. Anything
 * above that is a withdrawal larger than the one the user was shown.
 */
export function maxReceiptRawFor(usdcAmountRaw: bigint): bigint {
  return usdcAmountRaw;
}

/** The rule set, on a normalized instruction list. Used on Kamino's own instructions and on the compiled transaction. */
export function verifyKaminoLendInstructions(instructions: LendInstruction[], expectation: LendExpectation): LendStructuralResult {
  const wallet = expectation.walletPublicKey;
  // "All" exists only for a withdrawal. A deposit of "all" is not a thing we build or accept.
  const withdrawAll = expectation.kind === "withdraw" && expectation.amountRaw === LEND_WITHDRAW_ALL;
  if (!withdrawAll && !/^[1-9][0-9]*$/.test(expectation.amountRaw)) return fail("amount_mismatch", "expected_amount_invalid");
  const expectedAmount = withdrawAll ? 0n : BigInt(expectation.amountRaw);
  const obligation = kaminoObligationAddress(wallet);
  const usdcAccount = associatedTokenAddress(wallet, POSITION_IDENTITY.liquidityMint);
  if (obligation == null || usdcAccount == null) return fail("signer_mismatch", "wallet_invalid");

  /** True only when the position is RESOLVED and equal. A table-loaded (null) address never matches. */
  const is = (ix: LendInstruction, index: number, address: string): boolean => ix.accounts[index]?.address === address;

  // No instruction may be signed by anyone but the wallet.
  for (const ix of instructions) {
    for (const account of ix.accounts) {
      if (account.signer && account.address !== wallet) return fail("signer_mismatch", "foreign_signer");
    }
  }

  let unitLimitSeen = false;
  let unitPriceSeen = false;
  let loadedDataLimitSeen = false;
  let lookupTableSetups = 0;
  let priceRefreshes = 0;
  let actions = 0;
  let receiptAmountRaw: string | null = null;
  const setup = { userMetadata: 0, obligation: 0, obligationFarm: 0 };

  for (const ix of instructions) {
    if (!KAMINO_LEND_ALLOWED_PROGRAM_IDS.includes(ix.programId)) return fail("program_not_allowed", ix.programId);

    if (ix.programId === COMPUTE_BUDGET_PROGRAM_ID) {
      const tag = ix.data[0];
      if (tag === 2 && ix.data.length === 5 && !unitLimitSeen) {
        unitLimitSeen = true;
        if ((u32le(ix.data, 1) ?? Infinity) > KAMINO_LEND_MAX_COMPUTE_UNIT_LIMIT) return fail("compute_budget_too_high", "unit_limit");
      } else if (tag === 3 && ix.data.length === 9 && !unitPriceSeen) {
        unitPriceSeen = true;
        if ((u64le(ix.data, 1) ?? BigInt(Number.MAX_SAFE_INTEGER)) > BigInt(KAMINO_LEND_MAX_COMPUTE_UNIT_PRICE)) return fail("compute_budget_too_high", "unit_price");
      } else if (tag === 4 && ix.data.length === 5 && !loadedDataLimitSeen) {
        // SetLoadedAccountsDataSizeLimit — a CAP, so it can only make a transaction fail, never cost more. Once, and sane.
        loadedDataLimitSeen = true;
        const bytes = u32le(ix.data, 1) ?? 0;
        if (!(bytes > 0) || bytes > KAMINO_LEND_MAX_LOADED_ACCOUNTS_DATA_BYTES) return fail("compute_budget_too_high", "loaded_data_limit");
      } else {
        return fail("compute_budget_not_recognized", String(tag));
      }
      continue;
    }

    if (ix.programId === ASSOCIATED_TOKEN_PROGRAM_ID) {
      // Only "create if missing", only the wallet's own USDC account, paid for by the wallet.
      const ok = ix.data.length === 1 && ix.data[0] === 1 && ix.accounts.length >= 4 &&
        is(ix, 0, wallet) && is(ix, 1, usdcAccount) && is(ix, 2, wallet) && is(ix, 3, POSITION_IDENTITY.liquidityMint);
      if (!ok) return fail("token_account_setup_mismatch");
      continue;
    }

    if (ix.programId === ADDRESS_LOOKUP_TABLE_PROGRAM_ID) {
      // Only "create a table" (tag 0), owned and paid for by the wallet. Part of a first deposit.
      lookupTableSetups += 1;
      const ok = u32le(ix.data, 0) === 0 && ix.data.length === 13 && ix.accounts.length >= 3 && is(ix, 1, wallet) && is(ix, 2, wallet);
      if (!ok || lookupTableSetups > 1) return fail("lookup_table_setup_mismatch");
      continue;
    }

    if (ix.programId === SCOPE_PROGRAM_ID) {
      // ONE Scope "RefreshPriceList", as Kamino's own app sends: the approved reserve's price account, the instructions
      // sysvar, a short list of token ids — and no account of the user's (it can only write Scope's own price data).
      priceRefreshes += 1;
      const n = u32le(ix.data, 8);
      const shaped = ix.data.length >= 12 && hex(ix.data, 0, 8) === SCOPE_REFRESH_PRICE_LIST && n != null && n >= 1 &&
        n <= SCOPE_REFRESH_MAX_TOKENS && ix.data.length === 12 + 2 * n;
      const bound = ix.accounts.length >= 4 && ix.accounts.length <= 4 + 2 * SCOPE_REFRESH_MAX_TOKENS &&
        is(ix, 0, KAMINO_USDC_SCOPE_PRICES) && is(ix, 3, SYSVAR_INSTRUCTIONS_ID) &&
        ix.accounts.every((a) => a.address !== wallet && a.address !== usdcAccount && a.address !== obligation);
      if (!shaped || !bound || priceRefreshes > 1) return fail("price_refresh_mismatch");
      continue;
    }

    // Kamino Lend.
    if (ix.data.length < 8) return fail("klend_instruction_malformed", "short");
    const kind = hex(ix.data, 0, 8);
    if (kind === KAMINO_LEND_INSTRUCTION.refreshReserve || kind === KAMINO_LEND_INSTRUCTION.refreshObligation) {
      // Permissionless upkeep — it moves nothing of the user's. Any number, any reserve.
      if (ix.data.length !== 8) return fail("klend_instruction_malformed", "refresh");
      continue;
    }
    if (kind === KAMINO_LEND_INSTRUCTION.initUserMetadata) {
      setup.userMetadata += 1;
      if (ix.data.length !== 40 || !is(ix, 0, wallet) || !is(ix, 1, wallet)) return fail("klend_instruction_malformed", "init_user_metadata");
      continue;
    }
    if (kind === KAMINO_LEND_INSTRUCTION.initObligation) {
      setup.obligation += 1;
      // tag 0, id 0 — the same account kaminoObligationAddress derives.
      const ok = ix.data.length === 10 && ix.data[8] === 0 && ix.data[9] === 0 &&
        is(ix, 0, wallet) && is(ix, 1, wallet) && is(ix, 2, obligation) && is(ix, 3, POSITION_IDENTITY.marketAddress);
      if (!ok) return fail("klend_instruction_malformed", "init_obligation");
      continue;
    }
    if (kind === KAMINO_LEND_INSTRUCTION.initObligationFarmsForReserve) {
      setup.obligationFarm += 1;
      const ok = ix.data.length === 9 && is(ix, 0, wallet) && is(ix, 1, wallet) && is(ix, 2, obligation) &&
        is(ix, 4, POSITION_IDENTITY.reserveAddress) && is(ix, 7, POSITION_IDENTITY.marketAddress);
      if (!ok) return fail("klend_instruction_malformed", "init_obligation_farm");
      continue;
    }
    if (kind === KAMINO_LEND_INSTRUCTION.deposit || kind === KAMINO_LEND_INSTRUCTION.withdraw) {
      const thisKind: LendActionKind = kind === KAMINO_LEND_INSTRUCTION.deposit ? "deposit" : "withdraw";
      if (thisKind !== expectation.kind) return fail("klend_instruction_not_allowed", thisKind);
      actions += 1;
      const amount = u64le(ix.data, 8);
      if (ix.data.length !== 16 || amount == null) return fail("klend_instruction_malformed", thisKind);
      // Same account positions for both: owner, the wallet's Kamino account, market, reserve, USDC mint,
      // receipt mint, and the wallet's USDC account (source of a deposit, destination of a withdrawal).
      const bound = ix.accounts.length >= 14 && ix.accounts[0]?.signer === true &&
        is(ix, 0, wallet) && is(ix, 1, obligation) && is(ix, 2, POSITION_IDENTITY.marketAddress) &&
        is(ix, 4, POSITION_IDENTITY.reserveAddress) && is(ix, 5, POSITION_IDENTITY.liquidityMint) &&
        is(ix, 7, POSITION_IDENTITY.cTokenMint) && is(ix, 9, usdcAccount);
      if (!bound) return fail("account_mismatch", thisKind);
      if (thisKind === "deposit") {
        if (amount !== expectedAmount) return fail("amount_mismatch", `${amount}`);
      } else if (withdrawAll) {
        // Everything, and only by the program's own sentinel — never "a very large number".
        if (amount !== U64_MAX) return fail("amount_mismatch", `${amount}`);
        receiptAmountRaw = amount.toString();
      } else {
        // A stated amount can never be the sentinel: u64::MAX is far above any bound.
        if (amount <= 0n || amount > maxReceiptRawFor(expectedAmount)) return fail("amount_out_of_bounds", `${amount}`);
        receiptAmountRaw = amount.toString();
      }
      continue;
    }
    return fail("klend_instruction_not_allowed", kind);
  }

  if (actions !== 1) return fail("action_count", String(actions));

  // Opening a Kamino account: up to three steps, each at most once, and only with a deposit. A wallet that
  // already uses another Kamino product has some of them already, so a partial set is legitimate.
  const setupSteps = setup.userMetadata + setup.obligation + setup.obligationFarm;
  const firstTimeSetup = setupSteps > 0;
  if (setup.userMetadata > 1 || setup.obligation > 1 || setup.obligationFarm > 1) return fail("account_setup_incomplete", "repeated");
  if (firstTimeSetup && expectation.kind !== "deposit") return fail("account_setup_incomplete", "setup_on_withdraw");
  // A lookup table is created only alongside the user's metadata (which records it).
  if (lookupTableSetups > 0 && setup.userMetadata === 0) return fail("lookup_table_setup_mismatch", "table_without_metadata");

  return { ok: true, firstTimeSetup, receiptAmountRaw };
}

/** Solana's base fee for one signature. */
export const SOLANA_BASE_FEE_LAMPORTS = 5_000n;

/**
 * The network fee this transaction will pay, read from its own compute-budget instructions:
 * the base fee for its one signature, plus price × limit. null when it sets no limit — the fee is
 * then not knowable from the bytes, and we do not guess.
 */
export function kaminoLendNetworkFeeLamports(instructions: LendInstruction[]): bigint | null {
  let limit: bigint | null = null;
  let price = 0n;
  for (const ix of instructions) {
    if (ix.programId !== COMPUTE_BUDGET_PROGRAM_ID) continue;
    if (ix.data[0] === 2 && ix.data.length === 5) limit = BigInt(u32le(ix.data, 1) ?? 0);
    if (ix.data[0] === 3 && ix.data.length === 9) price = u64le(ix.data, 1) ?? 0n;
  }
  if (limit == null) return null;
  // Priority fee is micro-lamports per unit, rounded up to a whole lamport.
  return SOLANA_BASE_FEE_LAMPORTS + (limit * price + 999_999n) / 1_000_000n;
}

/** Decode a compiled transaction into the normalized list. Table-loaded accounts come back as null. */
export function decodeKaminoLendTransaction(unsignedTransactionBase64: string):
  | { ok: true; instructions: LendInstruction[]; feePayer: string; requiredSignatures: number; lookupTableAddresses: string[] }
  | { ok: false; reason: "undecodable" | "not_versioned" } {
  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(unsignedTransactionBase64, "base64")));
  } catch {
    return { ok: false, reason: "undecodable" };
  }
  const message = tx.message;
  if (message.version !== 0) return { ok: false, reason: "not_versioned" };
  const staticKeys = message.staticAccountKeys.map((k) => k.toBase58());
  const signers = message.header.numRequiredSignatures;
  const instructions: LendInstruction[] = message.compiledInstructions.map((ix) => ({
    programId: staticKeys[ix.programIdIndex] ?? "",
    data: Uint8Array.from(ix.data),
    accounts: ix.accountKeyIndexes.map((index) => ({ address: index < staticKeys.length ? staticKeys[index] : null, signer: index < signers })),
  }));
  return {
    ok: true,
    instructions,
    feePayer: staticKeys[0] ?? "",
    requiredSignatures: signers,
    lookupTableAddresses: message.addressTableLookups.map((l) => l.accountKey.toBase58()),
  };
}

/** The rule set on transaction bytes. This is what the browser runs before asking the wallet to sign. */
export function verifyKaminoLendTransaction(unsignedTransactionBase64: string, expectation: LendExpectation): LendStructuralResult {
  const decoded = decodeKaminoLendTransaction(unsignedTransactionBase64);
  if (!decoded.ok) return fail(decoded.reason);
  // Exactly one signature is asked for, and it is the wallet's — which also pays the fee.
  if (decoded.requiredSignatures !== 1 || decoded.feePayer !== expectation.walletPublicKey) return fail("signer_mismatch", "fee_payer");
  return verifyKaminoLendInstructions(decoded.instructions, expectation);
}
