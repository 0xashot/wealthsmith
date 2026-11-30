/**
 * kaminoVaults — READ-ONLY detection of Kamino Earn Vault positions (e.g.
 * "USDC in the Steakhouse USDC vault"), including vault shares that are STAKED in
 * a Kamino farm (which are not held in the wallet as tokens, so they can't be seen
 * from token balances).
 *
 * This uses the official Kamino SDK (`@kamino-finance/klend-sdk`, which is built on
 * `@solana/kit`). Because that SDK + its dependencies are heavy, this module is
 * imported DYNAMICALLY (see useWalletPortfolio) so it is code-split out of the main
 * bundle and its failure can never affect the rest of the app.
 *
 * STRICTLY READ-ONLY: only SDK read calls (getUserSharesBalanceAllVaults / vault
 * state reads). No signing, no transactions, no fund movement. No USD/APY invented.
 */
// Namespace import: the Kamino SDK is CJS and is excluded from Vite's dev
// dep-optimizer (see vite.config.ts), so `import { X }` named imports don't
// resolve in dev. A namespace import works across both dev and the production build.
import * as klend from "@kamino-finance/klend-sdk";
import { createSolanaRpc, address } from "@solana/kit";
import { lookupMint, shortMint, type WalletPosition } from "./walletPosition";
import { STEAKHOUSE_IDENTITY, buildSteakhouseExistingPosition, toSteakhouseWalletPosition, deriveReserveGate, type ReserveWithdrawalGate, type SteakhouseReserveEntry, type ReserveGateInput } from "./steakhouseExistingPosition";

/**
 * THE VAULT'S APY — WHAT IS SHOWN, AND WHY (Ashot's decision, 2026-12-01).
 *
 * The figure shown is the one KAMINO PUBLISHES for the vault, and only when it agrees (within 10%) with
 * what the SDK computes from the vault's own on-chain state. Two sources must agree before a rate
 * reaches a Portfolio row; when they do not — or either is missing — the row shows no APY ("—"), never
 * one of the two.
 *
 * This replaced "the SDK computes the rate, parameterized by a MEASURED slot duration". That was right
 * in July 2026, when the program accrued per slot and a wrong constant skewed every rate (a hardcoded
 * 450 ms was 8.4% off the measured 415 ms). It stopped being right when slots shortened to about 215 ms:
 * the installed SDK multiplies every rate by 500 / slotDurationMs, the program no longer accrues that
 * way, and with the measured figure the SDK reported the Steakhouse USDC vault at 9.38% where Kamino
 * published 3.93% (and the USDC reserve at 10.00% where it really paid 4.17%, measured on chain). At the
 * same time the slot estimator's sanity floor refused the real network, so this whole reader threw and
 * vault positions vanished from the Portfolio.
 *
 * So the SDK is now given its own NOMINAL slot duration — the value at which its scaling factor is 1.
 * That is not a claim about how long a slot takes (nothing here measures or assumes that); it is the
 * setting under which the SDK's arithmetic adds no scaling of its own. Under it the SDK computed 3.91%
 * for that vault against a published 3.93%. If the SDK and the program drift apart again, the two
 * figures stop agreeing and the APY disappears instead of going wrong — which is the point of the check.
 *
 * A per-wallet read cannot use the reserve card's method (a measurement between two reads minutes
 * apart): the Portfolio is read once, now.
 */
import { NOMINAL_SLOT_MS } from "../suggestions/solanaSlotDurationEstimator";

import { agreedKaminoVaultApyPct, fetchKaminoVaultPublishedApyPct } from "./kaminoVaultApy";

function decodeVaultName(bytes: Uint8Array | number[] | undefined): string | undefined {
  if (!bytes) return undefined;
  const arr = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
  const name = new TextDecoder().decode(arr).replace(/\0+/g, "").trim();
  return name.length > 0 ? name : undefined;
}

/**
 * Read the user's Kamino vault positions (unstaked + farm-staked shares) and map
 * each to a normalized WalletPosition. `rpcUrl` is the app's configured RPC.
 */
export async function fetchKaminoVaultPositions(
  rpcUrl: string,
  ownerBase58: string
): Promise<WalletPosition[]> {
  const rpc = createSolanaRpc(rpcUrl);

  // The SDK's NOMINAL slot duration: its scaling factor is then 1 (see the header). Not a measurement and
  // not an assumption about the network — and the APY below is shown only if Kamino's published figure agrees.
  const client = new klend.KaminoVaultClient(rpc, NOMINAL_SLOT_MS);
  const sharesByVault = await client.getUserSharesBalanceAllVaults(address(ownerBase58));

  // Current slot for the shares → underlying-token conversion below.
  let currentSlot: bigint | undefined;
  try {
    currentSlot = await rpc.getSlot({ commitment: "confirmed" }).send();
  } catch {
    // If the slot read fails, positions still show (without a token amount).
  }

  const positions: WalletPosition[] = [];
  for (const [vaultAddress, shares] of sharesByVault) {
    if (!(Number(shares.totalShares) > 0)) continue;

    let mint: string | undefined;
    let vaultName: string | undefined;
    let steakhouseVaultMaxRaw: string | null = null;
    let steakhouseReserveGate: ReserveWithdrawalGate = "unresolved"; // fail-closed default
    const steakhouseBreakdown: SteakhouseReserveEntry[] = [];
    let uiAmount: number | undefined;
    let apy: number | undefined;
    try {
      const vault = new klend.KaminoVault(rpc, vaultAddress);
      const state = await vault.getState();
      mint = state.tokenMint.toString();
      vaultName = decodeVaultName(state.name as unknown as Uint8Array | number[]);
      if (currentSlot != null) {
        // Underlying token amount = shares × tokensPerShare (the on-chain,
        // Kamino-computed exchange rate). This is the actual USDC amount, not an
        // invented figure. APY comes from the SDK's vault yield calc (net of fees).
        // Both best-effort: if either fails, the position still shows.
        try {
          const reserves = await client.loadVaultReserves(state);
          const tokensPerShare = await client.getTokensPerShareSingleVault(
            state,
            currentSlot,
            reserves,
            currentSlot
          );
          uiAmount = Number(shares.totalShares.mul(tokensPerShare));
          const apys = await client.getVaultActualAPY(state, currentSlot, reserves);
          // Shown only when Kamino's published figure and the SDK's agree — otherwise no APY at all.
          const published = await fetchKaminoVaultPublishedApyPct(vaultAddress.toString());
          apy = agreedKaminoVaultApyPct(published, Number(apys.netAPY) * 100);
          // Step 17C — for the EXACT approved Steakhouse vault, capture the deployed-program maximum
          // instant-withdrawable amount (idle + per-reserve available, capped by the vault's claim).
          // Guarded → null (UNRESOLVED) on any failure; never a positive estimate.
          if (vaultAddress.toString() === STEAKHOUSE_IDENTITY.vaultAddress) {
            try { steakhouseVaultMaxRaw = (await client.getMaxInstantWithdrawableAmount(state, currentSlot, reserves)).floor().toString(); } catch { steakhouseVaultMaxRaw = null; }
            // Step 17C.1/17C.2 — getMaxInstantWithdrawableAmount does NOT gate on reserve status,
            // emergency mode, or block_ctoken_usage (verified: vault.js references none of them; reserve.js
            // references blockCtokenUsage only in the config-UPDATE builder, never in liquidity math). So we
            // decode all of them explicitly per MATERIAL reserve (ctokenAllocation > 0), plus each market's
            // emergency mode. block_ctoken_usage is treated as APPLICABLE because the KVault `withdraw`
            // instruction's withdrawFromReserveAccounts context redeems the reserve's cTokens (accounts:
            // reserve, ctokenVault, reserveCollateralMint, reserveLiquiditySupply, klendProgram) to source
            // underlying beyond idle; the client SDK cannot prove the on-chain redemption CPI ignores the
            // flag, so an enabled flag ⇒ withdrawal_blocked. Any blocking → block/emergency; any undecodable
            // → unresolved. Never assumed permitted. The whole position fails closed on any blocking reserve
            // because the aggregate max-instant sum cannot be safely decomposed to isolate idle liquidity.
            try {
              // Gather raw config for every MATERIAL reserve (ctokenAllocation > 0), resolve each distinct
              // market's emergency mode, then derive the combined gate + breakdown via the pure fail-closed
              // helper. Missing values pass as null → unresolved (never coerced permissive).
              const marketEmergency = new Map<string, boolean | null>();
              const gateInputs: ReserveGateInput[] = [];
              for (const alloc of (state as any).vaultAllocationStrategy ?? []) {
                const rAddr = alloc?.reserve?.toString?.();
                if (!rAddr || rAddr === "11111111111111111111111111111111" || !(Number(alloc?.ctokenAllocation ?? 0) > 0)) continue; // not material
                const reserve: any = (reserves as any).get?.(alloc.reserve);
                const mktAddr = reserve?.state?.lendingMarket?.toString?.() ?? null;
                if (mktAddr && !marketEmergency.has(mktAddr)) {
                  try { const mkt: any = await (klend as any).LendingMarket?.fetch?.(rpc, address(mktAddr)); marketEmergency.set(mktAddr, mkt ? Number(mkt.emergencyMode ?? mkt.data?.emergencyMode ?? 0) !== 0 : null); }
                  catch { marketEmergency.set(mktAddr, null); }
                }
                gateInputs.push({
                  reserveAddress: rAddr,
                  ctokenAllocation: alloc?.ctokenAllocation ?? null,
                  status: reserve?.state?.config?.status ?? null,
                  emergencyMode: reserve?.state?.config?.emergencyMode ?? null,
                  blockCtokenUsage: reserve?.state?.config?.blockCtokenUsage ?? null,
                  lendingMarket: mktAddr,
                  marketEmergency: mktAddr ? (marketEmergency.get(mktAddr) ?? null) : null,
                  sourceSlot: currentSlot != null ? Number(currentSlot) : 0,
                  fresh: currentSlot != null,
                });
              }
              const derived = deriveReserveGate(gateInputs);
              steakhouseReserveGate = derived.gate;
              steakhouseBreakdown.push(...derived.breakdown);
            } catch { steakhouseReserveGate = "unresolved"; }
          }
        } catch {
          // amount/apy are best-effort
        }
      }
    } catch {
      // Vault metadata is best-effort; the position is still shown.
    }

    const known = mint ? lookupMint(mint) : undefined;

    // Step 17C — the exact Steakhouse vault gets a canonical existing-position with SEPARATE recognized
    // and verified currently-withdrawable values (fail-closed). USD is applied later (post-price) from
    // the token amounts; here recognized/liquid USD stay null.
    if (vaultAddress.toString() === STEAKHOUSE_IDENTITY.vaultAddress) {
      const recognizedRaw = uiAmount != null && Number.isFinite(uiAmount) ? BigInt(Math.round(uiAmount * 1e6)).toString() : null;
      const record = buildSteakhouseExistingPosition({
        totalShareRaw: shares.totalShares.toString(),
        recognizedUnderlyingRaw: recognizedRaw,
        vaultMaxInstantWithdrawableRaw: steakhouseVaultMaxRaw,
        // 17C.1 — vault gate is PROVEN permitted: the KVault VaultState (SDK 9.1.2) has no pause/withdrawal-
        // disable field (only minWithdrawAmount + withdrawalPenalty). Reserve gate is DECODED, fail-closed.
        vaultGate: "permitted",
        reserveGate: steakhouseReserveGate,
        perReserveBreakdown: steakhouseBreakdown,
        vaultFresh: currentSlot != null && uiAmount != null,
        price: { usdcPriceUsd: null, fresh: false },
        apy: { valuePct: apy ?? null, fresh: apy != null },
        observedAt: new Date().toISOString(),
        sourceSlot: currentSlot != null ? Number(currentSlot) : 0,
      });
      const wp = toSteakhouseWalletPosition(record, { name: vaultName ?? known?.name, icon: known?.icon });
      if (wp) { positions.push({ ...wp, liquidUnderlyingAmount: record.currentlyLiquidUnderlyingAmount ?? undefined }); continue; }
    }

    positions.push({
      id: `kamino-vault-${vaultAddress.toString()}`,
      source: "kamino",
      type: "protocol",
      symbol: known?.symbol ?? (mint ? shortMint(mint) : "Vault"),
      // Show the vault name (e.g. "Steakhouse USDC") as the asset name.
      name: vaultName ?? known?.name,
      mint,
      icon: known?.icon,
      protocol: "Kamino",
      amount: uiAmount != null ? String(uiAmount) : "",
      uiAmount,
      // Single underlying token → one long leg, priced by the vault token mint.
      legs: mint && uiAmount != null ? [{ mint, uiAmount, side: "long" }] : undefined,
      side: "supplied",
      detection: "protocol_api",
      valueUsd: null,
      apy: apy ?? null,
      // Resolved identity for Safety Buffer vetting — ANY Kamino curated vault (Allez, Sentora, Gauntlet, …). The
      // product name is the on-chain vault name and the canonical id is the vault address; the buffer vetting resolves
      // these dynamically. No curator is special-cased here; when a resolved vault name is absent it stays generic.
      ...(vaultName
        ? {
            curatedLending: {
              protocol: "Kamino",
              productName: vaultName,
              curator: null,
              vaultAddress: vaultAddress.toString(),
              detectionConfidence: "high" as const,
            },
          }
        : {}),
    });
  }
  return positions;
}
