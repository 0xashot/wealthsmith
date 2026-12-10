/**
 * kaminoVaultContracts — what travels between the app and the server for an in-app Kamino Vault (any Kamino USDC
 * vault the wallet already holds) deposit or withdrawal, and the one judgement of what such a transaction may DO.
 * Same shape as the other lend plans (lendExecutionContracts) so one review reads them all, plus the vault's
 * share figures and which vault it is.
 *
 * The caller names an action, an amount and the VAULT — one it already holds a position in; the server reads that
 * vault from the chain and refuses anything that is not a Kamino USDC vault. The server never signs or submits.
 *
 * WHO MAY DEPOSIT: only a wallet that already holds a position in the vault (Ashot's rule of 2026-12-01: users
 * may act on positions they already hold, even where the protocol did not pass vetting). The server enforces it;
 * a wallet with no position gets `no_position`.
 *
 * SHARES ARE COUNTED WHEREVER THEY SIT. A position's shares are in the wallet's share account, in the vault's
 * farm, or both. Every share figure here is the two added together.
 */
import type { LendExecutionPlan, LendExecutionTerms } from "./lendExecutionContracts";

export const KAMINO_VAULT_EXECUTION_CONTRACT_VERSION = "kamino_vault_execution_contract_1.0.0" as const;

export interface KaminoVaultExecutionTerms extends Omit<LendExecutionTerms, "providerId" | "venueName" | "firstTimeSetup" | "shareSymbol"> {
  // Always false: opening the wallet's farm account or a token account shows as plain account rent.
  firstTimeSetup: false;
  providerId: "kamino_vault";
  venueName: "Kamino Vault";
  /** The vault's share mint. */
  shareMint: string;
  shareDecimals: 6;
  /** Signed change of the wallet's vault shares (wallet + farm) in simulation: positive for a deposit, negative for a withdrawal. */
  shareDeltaRaw: string;
  /** The vault, as the request named it. */
  vaultAddress: string;
  /** The vault's farm and lookup table, as its on-chain state names them (null = none) — what the app's check binds to. */
  vaultFarm: string | null;
  vaultLookupTable: string | null;
}

export interface KaminoVaultExecutionPlan extends Omit<LendExecutionPlan, "terms"> {
  terms: KaminoVaultExecutionTerms;
}

/**
 * SOL that may leave the wallet. Ordinary: the network fee and up to two token accounts' rent (0.00204 SOL each).
 * With the farm account opened (0.00729 SOL, measured on a live account 2026-12-10): that on top.
 */
export const KAMINO_VAULT_MAX_SOL_COST_LAMPORTS = { ordinary: 5_000_000n, opensFarmAccount: 13_000_000n } as const;
/** The most SOL that may ARRIVE: a withdrawal of everything closes the emptied share account and its rent comes back. */
export const KAMINO_VAULT_MAX_RENT_REFUND_LAMPORTS = 3_000_000n;
/** A deposit may take this many raw USDC units LESS than asked (the vault rounds to whole shares). Never more. */
export const KAMINO_VAULT_DEPOSIT_ROUNDING_RAW = 3n;
/** A stated withdrawal may land this far from the amount asked for, in parts per 10,000 (10 = 0.1%), plus 2 raw. */
export const KAMINO_VAULT_WITHDRAW_TOLERANCE_BPS = 10n;
/**
 * One share is worth at least 1 USDC (see maxVaultSharesRawFor). So the shares moved are never more than the USDC
 * moved, and — until a share is worth more than this many USDC — never less than this fraction of it.
 */
export const KAMINO_VAULT_MAX_SHARE_PRICE = 3n;

export type KaminoVaultEffectFailure = "asset_delta_mismatch" | "share_delta_mismatch" | "sol_cost_too_high";

/**
 * PURE. Signed changes of the wallet's USDC and of its vault shares (wallet + farm), and the SOL that left it.
 *   deposit  — USDC falls by the amount asked (up to 3 raw less, never more); shares rise, by no more than the
 *              USDC paid and no less than a third of it.
 *   withdraw — USDC rises to within 0.1% (+2 raw) of the amount asked; shares fall, by no more than the USDC
 *              received (+1) and no less than a third of it.
 *   all      — every share the wallet held is gone and USDC arrives: at least that many, at most three times.
 *   SOL      — between zero and the ceiling; only a withdrawal of everything may bring SOL in (the share
 *              account's rent), up to its own ceiling.
 */
export function judgeKaminoVaultEffect(
  params: { kind: "deposit" | "withdraw"; amountRaw: bigint; all?: boolean; opensFarmAccount: boolean; shareBalanceBeforeRaw: bigint },
  usdcDeltaRaw: bigint,
  shareDeltaRaw: bigint,
  solCostLamports: bigint,
): KaminoVaultEffectFailure | null {
  if (params.kind === "deposit") {
    const taken = -usdcDeltaRaw;
    if (taken > params.amountRaw || taken < params.amountRaw - KAMINO_VAULT_DEPOSIT_ROUNDING_RAW) return "asset_delta_mismatch";
    if (shareDeltaRaw <= 0n || shareDeltaRaw > taken || shareDeltaRaw * KAMINO_VAULT_MAX_SHARE_PRICE < taken) return "share_delta_mismatch";
  } else if (params.all === true) {
    const burned = -shareDeltaRaw;
    if (burned <= 0n || burned !== params.shareBalanceBeforeRaw) return "share_delta_mismatch";
    if (usdcDeltaRaw < burned || usdcDeltaRaw > burned * KAMINO_VAULT_MAX_SHARE_PRICE) return "asset_delta_mismatch";
  } else {
    const band = (params.amountRaw * KAMINO_VAULT_WITHDRAW_TOLERANCE_BPS) / 10_000n + 2n;
    if (usdcDeltaRaw < params.amountRaw - band || usdcDeltaRaw > params.amountRaw + band) return "asset_delta_mismatch";
    const burned = -shareDeltaRaw;
    if (burned <= 0n || burned > usdcDeltaRaw + 1n || burned * KAMINO_VAULT_MAX_SHARE_PRICE < usdcDeltaRaw) return "share_delta_mismatch";
  }
  const ceiling = params.opensFarmAccount ? KAMINO_VAULT_MAX_SOL_COST_LAMPORTS.opensFarmAccount : KAMINO_VAULT_MAX_SOL_COST_LAMPORTS.ordinary;
  const floor = params.kind === "withdraw" && params.all === true ? -KAMINO_VAULT_MAX_RENT_REFUND_LAMPORTS : 0n;
  if (solCostLamports < floor || solCostLamports > ceiling) return "sol_cost_too_high";
  return null;
}

/**
 * PURE. The shares to ask for so that about `wantUsdcRaw` arrives, from one measured withdrawal: `probeShares`
 * shares paid `probeUsdcRaw`. Rounded UP to a whole share (the user gets at least what they asked for, by at most
 * one share's worth), never more than the wallet holds. null when the measurement cannot be used.
 */
export function vaultSharesForUsdc(wantUsdcRaw: bigint, probe: { sharesRaw: bigint; usdcRaw: bigint }, heldSharesRaw: bigint): bigint | null {
  if (wantUsdcRaw <= 0n || probe.sharesRaw <= 0n || probe.usdcRaw <= 0n || heldSharesRaw <= 0n) return null;
  const shares = (wantUsdcRaw * probe.sharesRaw + probe.usdcRaw - 1n) / probe.usdcRaw;
  if (shares <= 0n) return null;
  return shares > heldSharesRaw ? heldSharesRaw : shares;
}
