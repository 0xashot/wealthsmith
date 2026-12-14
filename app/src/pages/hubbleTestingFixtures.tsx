/**
 * hubbleTestingFixtures — what a Hubble holder sees in Yield Strategies (hubbleDecision, 2026-12-14), for the internal
 * /testing gallery ("Hubble" tab; open directly with /testing?tab=hubble).
 *
 * Every row is built by the REAL reader (hubbleLoanToPosition) from sample loans, and shown in the REAL Yield
 * Strategies table. Values use SAMPLE prices (SOL $140, mSOL $175, USDH $1) — never a live read. Fixture-only.
 */
import type { ReactNode } from "react";
import PortfolioYieldStrategies from "../components/PortfolioYieldStrategies";
import { hubbleLoanToPosition, type HubbleLoanFacts } from "../wallet/hubble";
import type { WalletPosition } from "../wallet/walletPosition";
import { PORT_YIELD_CAPTION, PORT_YIELD_TITLE } from "../state/approvedCopy";
import "../styles/dashboard.css";

const SAMPLE_PRICE: Record<string, number> = {
  So11111111111111111111111111111111111111112: 140,
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: 175,
  USDH1SM1ojwWUga67PGrgFWUHibbjqMvuMaDkRJTgkX: 1,
};

/** The reader's row, valued the way the price pass would: legs summed, debt subtracted, any unpriced leg → "—". */
function row(facts: Partial<HubbleLoanFacts> & { id: string }): WalletPosition {
  const p = hubbleLoanToPosition({ debtUsdh: 0, base: {}, extras: [], unknownCollateralCount: 0, stabilityFeeBps: 1500, ...facts });
  if (!p) throw new Error("empty sample loan");
  let total = 0;
  for (const leg of p.legs ?? []) {
    const price = SAMPLE_PRICE[leg.mint];
    if (price == null) return { ...p, valueUsd: null };
    total += (leg.side === "debt" ? -1 : 1) * price * leg.uiAmount;
  }
  return { ...p, valueUsd: total };
}

function Table({ positions }: { positions: WalletPosition[] }) {
  return (
    <div className="dashboard__main">
      <PortfolioYieldStrategies
        title={PORT_YIELD_TITLE}
        caption={PORT_YIELD_CAPTION}
        positions={positions}
        walletUsdc={{ raw: 0n, priceUsd: 1 }}
        aboveBufferRaw={null}
        demo
      />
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
    when: "3 SOL + 1 mSOL deposited, 190.5 USDH borrowed in the main market. The debt sits under the collateral, in grey, with what it costs a year (15%, read live from its market). A loan earns nothing, so APY and Est. Earnings stay “—”. More → Manage opens Hubble’s app.",
    node: <Table positions={[LOAN]} />,
  },
  {
    key: "collateral",
    label: "Debt repaid, collateral still deposited (used to be hidden)",
    when: "No debt left, 2.5 SOL still in Hubble: a collateral row with “No debt” under it and no cost. With two tokens left, the row shows both, with both logos, like a pool.",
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
