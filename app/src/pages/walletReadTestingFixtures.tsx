/**
 * walletReadTestingFixtures — every state a FAILED wallet read can leave the screen in (walletReadFailure, 2026-12-14),
 * for the internal /testing gallery ("Wallet Read" tab; open directly with /testing?tab=wallet_read).
 *
 * The Dashboard cases render the REAL DashboardBody, fed the sample wallet the way Demo Mode is, with `demo.read`
 * set to what the wallet hook returns in that state. The Portfolio cases render the page's own sections and the
 * same note / error card the page shows. Fixture-only: no wallet is read and nothing is sent.
 */
import type { ReactNode } from "react";
import DashboardBody from "../components/DashboardBody";
import PortfolioAllocationDonuts from "../components/PortfolioAllocationDonuts";
import LiquidAssetsCard from "../components/LiquidAssetsCard";
import EarningAssetsCard from "../components/EarningAssetsCard";
import WalletReadErrorPage from "../components/WalletReadErrorPage";
import { demoWalletPositions, DEMO_NET_CONTRIBUTIONS_USD } from "../state/demoWalletPositions";
import { DEMO_GOAL, DEMO_PRICED_AS_OF } from "../suggestions/demoContributionScenario";
import { useDemoContributionRail } from "../suggestions/useDemoContributionRail";
import { getLiquidPositions, getProtocolPositions, getStakedPositions } from "../wallet/walletSummary";
import {
  LIVE_WALLET_ERROR_ALL,
  PORT_DEPLOYMENT_TITLE,
  PORT_STAKED_CAPTION,
  PORT_STAKED_TITLE,
  PORT_YIELD_CAPTION,
  PORT_YIELD_TITLE,
} from "../state/approvedCopy";
import "../styles/dashboard.css";

interface Case {
  key: string;
  label: string;
  /** What happened, in one line. */
  when: string;
  node: ReactNode;
}

function Dashboard({ read, empty }: { read?: { warning?: string; error?: string }; empty?: boolean }) {
  const rail = useDemoContributionRail(DEMO_GOAL, demoWalletPositions, []);
  return (
    <div className="dashboard__main">
      <DashboardBody
        goal={DEMO_GOAL}
        demo={{
          positions: empty ? [] : demoWalletPositions,
          pricedAsOf: DEMO_PRICED_AS_OF,
          netContributionsUsd: DEMO_NET_CONTRIBUTIONS_USD,
          targetSummary: rail.targetSummary,
          ...(read ? { read } : {}),
        }}
      />
    </div>
  );
}

function PortfolioBody() {
  const positions = demoWalletPositions;
  return (
    <div className="dashboard__main">
      <PortfolioAllocationDonuts positions={positions} completeness={null} />
      <section className="dash-section" aria-label={PORT_DEPLOYMENT_TITLE}>
        <h2 className="dash-section__title">{PORT_DEPLOYMENT_TITLE}</h2>
        <LiquidAssetsCard positions={getLiquidPositions(positions)} completeness={null} />
        <EarningAssetsCard title={PORT_STAKED_TITLE} caption={PORT_STAKED_CAPTION} valueHeader="Value" positions={getStakedPositions(positions)} completeness={null} />
        <EarningAssetsCard title={PORT_YIELD_TITLE} caption={PORT_YIELD_CAPTION} valueHeader="Value" positions={getProtocolPositions(positions)} completeness={null} />
      </section>
    </div>
  );
}

export const WALLET_READ_GALLERY_CASES: Case[] = [
  {
    key: "dash_normal",
    label: "Dashboard · normal read (for comparison)",
    when: "Every read worked. No note.",
    node: <Dashboard />,
  },
  {
    key: "dash_kept",
    label: "Dashboard · a refresh failed — the last read is kept",
    when: "A refresh failed (for example a 502 while the server restarted). The last successful read stays exactly as it was, with no note. The app tries once more by itself after 5 s.",
    node: <Dashboard />,
  },
  {
    key: "dash_error",
    label: "Dashboard · the first read failed — nothing to keep",
    when: "No read has worked yet in this session. A banner says so, with Refresh; the total shows “—”, never $0 or the hand-added assets alone. One automatic retry after 5 s. (Refresh does nothing on this testing page.)",
    node: <Dashboard empty read={{ error: LIVE_WALLET_ERROR_ALL }} />,
  },
  {
    key: "dash_before",
    label: "Dashboard · BEFORE the fix — what a failed read used to show",
    when: "The same failure before 2026-12-14: an empty portfolio, no message, and no new read until the wallet was reconnected.",
    node: <Dashboard empty />,
  },
  {
    key: "port_kept",
    label: "Portfolio · a refresh failed — the last read is kept",
    when: "The last successful read stays exactly as it was, with no note.",
    node: <PortfolioBody />,
  },
  {
    key: "port_error",
    label: "Portfolio · the first read failed — nothing to keep (a page of its own)",
    when: "The page header and the suggestions panel are hidden; the navigation bar stays above. Refresh reads the wallet again. One automatic retry after 5 s. (Refresh does nothing on this testing page.)",
    node: <WalletReadErrorPage onTryAgain={() => {}} />,
  },
  {
    key: "port_error_retrying",
    label: "Portfolio · Refresh pressed — reading",
    when: "The page stays while the wallet is read again; it goes as soon as a read works, or stays if it fails again.",
    node: <WalletReadErrorPage onTryAgain={() => {}} retrying />,
  },
];
