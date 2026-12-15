/**
 * hubbleTestingFixtures — what a Hubble holder sees in Yield Strategies (hubbleDecision, 2026-12-14), for the internal
 * /testing gallery ("Hubble" tab; open directly with /testing?tab=hubble).
 *
 * Every row is built by the REAL reader (hubbleLoanToPosition) from sample loans, and shown in the REAL Yield
 * Strategies table. Values use SAMPLE prices (SOL $140, mSOL $175, USDH $1) — never a live read. Fixture-only.
 */
import type { ReactNode } from "react";
import { Keypair } from "@solana/web3.js";
import PortfolioYieldStrategies from "../components/PortfolioYieldStrategies";
import { HubbleSeamContext } from "../components/hubble/hubbleSeam";
import { hubbleLoanToPosition, type HubbleBaseCollateralKey, type HubbleLoanFacts } from "../wallet/hubble";
import type { HubbleLoanIdentity, WalletPosition } from "../wallet/walletPosition";
import { HUBBLE_STATES, hubbleWalkthroughSeam, hubbleWalkthroughWallet } from "./hubbleWalkthroughFixtures";
import { PORT_YIELD_CAPTION, PORT_YIELD_TITLE } from "../state/approvedCopy";
import "../styles/dashboard.css";

const SAMPLE_PRICE: Record<string, number> = {
  So11111111111111111111111111111111111111112: 140,
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: 175,
  USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX: 1,
};

/** Hubble's collateral index, mint and decimals for the named collateral fields (its CollateralToken enum). */
const COLLATERAL_INFO: Record<HubbleBaseCollateralKey, { index: number; mint: string; decimals: number; symbol: string }> = {
  sol: { index: 0, mint: "So11111111111111111111111111111111111111112", decimals: 9, symbol: "SOL" },
  eth: { index: 1, mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", decimals: 8, symbol: "ETH" },
  btc: { index: 2, mint: "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E", decimals: 6, symbol: "BTC" },
  srm: { index: 3, mint: "SRMuApVNdxXokk5GT7XD5cUUgXMBCoAz2LHeuAoKWRt", decimals: 6, symbol: "SRM" },
  ray: { index: 4, mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", decimals: 6, symbol: "RAY" },
  ftt: { index: 5, mint: "AGFEad2et2ZJif9jaGpdMixQqvW5i81aBdvKe7PHNfz3", decimals: 6, symbol: "FTT" },
  msol: { index: 6, mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", decimals: 9, symbol: "mSOL" },
};

/** A sample loan's execution identity (2026-12-15) — what Repay / Withdraw name. A synthetic loan account per row. */
function identity(facts: Partial<HubbleLoanFacts> & { id: string }): HubbleLoanIdentity {
  const seed = [...facts.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 251, 7);
  return {
    metadata: Keypair.fromSeed(Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? seed : 17))).publicKey.toBase58(),
    market: Keypair.fromSeed(Uint8Array.from({ length: 32 }, () => 62)).publicKey.toBase58(),
    debtRaw: String(Math.round((facts.debtUsdh ?? 0) * 1e6)),
    collateral: [
      ...Object.entries(facts.base ?? {}).map(([k, amount]) => {
        const c = COLLATERAL_INFO[k as HubbleBaseCollateralKey];
        return { index: c.index, mint: c.mint, raw: String(Math.round((amount ?? 0) * 10 ** c.decimals)), decimals: c.decimals, symbol: c.symbol };
      }),
      // A token the SDK does not know by mint: named by Hubble's index only (the server reads its mint from the chain).
      ...(facts.extras ?? []).map((x) => ({ index: x.tokenId, mint: null, raw: String(Math.round(x.amount * 1e9)), decimals: null, symbol: null })),
    ],
  };
}

/** The reader's row, valued the way the price pass would: legs summed, debt subtracted, any unpriced leg → "—". */
function row(facts: Partial<HubbleLoanFacts> & { id: string }): WalletPosition {
  const p = hubbleLoanToPosition({ debtUsdh: 0, base: {}, extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500, loan: identity(facts), ...facts });
  if (!p) throw new Error("empty sample loan");
  let total = 0;
  for (const leg of p.legs ?? []) {
    const price = SAMPLE_PRICE[leg.mint];
    if (price == null) return { ...p, valueUsd: null };
    total += (leg.side === "debt" ? -1 : 1) * price * leg.uiAmount;
  }
  return { ...p, valueUsd: total };
}

/** The gallery's wallet: 250 USDH, no USDC (the walkthrough's first state). */
const GALLERY_STATE = HUBBLE_STATES[0];
const GALLERY_WALLET = hubbleWalkthroughWallet(GALLERY_STATE);

/**
 * The real table. Its Repay / Withdraw run on the walkthrough's PRETEND server and wallet (never a real one), in Demo
 * Mode: the review shows, Approve is disabled.
 */
function Table({ positions }: { positions: WalletPosition[] }) {
  return (
    <div className="dashboard__main">
      <HubbleSeamContext.Provider value={hubbleWalkthroughSeam(GALLERY_STATE, positions)}>
        <PortfolioYieldStrategies
          title={PORT_YIELD_TITLE}
          caption={PORT_YIELD_CAPTION}
          positions={positions}
          walletUsdc={{ raw: GALLERY_WALLET.usdcRaw, priceUsd: 1 }}
          walletPositions={GALLERY_WALLET.positions}
          aboveBufferRaw={null}
          demo
        />
      </HubbleSeamContext.Provider>
    </div>
  );
}

const LOAN = row({ id: "hubble-loan-sample-1", debtUsdh: 190.5, base: { sol: 3, msol: 1 } });
const COLLATERAL = row({ id: "hubble-loan-sample-2", base: { sol: 2.5 } });
const COLLATERAL_TWO = row({ id: "hubble-loan-sample-3", base: { sol: 1, msol: 0.5 } });
const UNPRICED = row({ id: "hubble-loan-sample-4", debtUsdh: 42, base: { btc: 0.01 }, extras: [{ tokenId: 11, amount: 30 }] });
const FTT_DUST = row({ id: "hubble-loan-sample-6", debtUsdh: 256.82, base: { sol: 2.6, ftt: 0.0128 } });
const SMALL_MARKET = row({ id: "hubble-loan-sample-5", debtUsdh: 12, base: { sol: 1 }, stabilityFeeBps: 25 });

export const HUBBLE_GALLERY_CASES: Array<{ key: string; label: string; when: string; node: ReactNode }> = [
  {
    key: "loan",
    label: "A loan with debt",
    when: "3 SOL + 1 mSOL deposited, 190.5 USDH borrowed in the main market. The debt sits under the collateral, in grey, with what it costs a year (15%, read live from its market). A loan earns nothing, so APY and Est. Earnings stay “—”. More → Repay (USDH, with any shortfall converted from USDC), Withdraw greyed with “Repay the debt first”, and Manage (Hubble’s app). Demo Mode: the review shows, Approve is disabled.",
    node: <Table positions={[LOAN]} />,
  },
  {
    key: "collateral",
    label: "Debt repaid, collateral still deposited (used to be hidden)",
    when: "No debt left, 2.5 SOL still in Hubble: a collateral row with “No debt” under it and no cost. With two tokens left, the row shows both, with both logos, like a pool. More → Withdraw (all of it, in one transaction) and Manage.",
    node: <Table positions={[COLLATERAL, COLLATERAL_TWO]} />,
  },
  {
    key: "unpriced",
    label: "Collateral with no trustworthy price",
    when: "Old Sollet BTC and LDO have no usable price, so the value stays “—” rather than leaving them out.",
    node: <Table positions={[UNPRICED]} />,
  },
  {
    key: "dust",
    label: "Tiny leftover FTT (from old liquidations)",
    when: "0.0128 FTT has no trustworthy price, but it is worth a few cents at most: it is named, and left out of the value, so the loan still gets one.",
    node: <Table positions={[FTT_DUST]} />,
  },
  {
    key: "small_market",
    label: "A loan in the smaller market",
    when: "That market charges 0.25% a year.",
    node: <Table positions={[SMALL_MARKET]} />,
  },
  {
    key: "all",
    label: "All four together, as one wallet would show them",
    when: "Sorted by value, as on the Portfolio.",
    node: <Table positions={[LOAN, COLLATERAL, UNPRICED, SMALL_MARKET]} />,
  },
];
