/**
 * Every state of a native SOL stake, unstake and withdrawal, each opened directly
 * (`/swap-walkthrough?stake=…`).
 *
 * Two kinds of state, as for Kamino:
 *   • FROZEN — the confirm step opened at one state. Nothing runs until a Refresh / Try Again is pressed;
 *              then it carries on with the pretend server and wallet, as the app would with real ones.
 *   • LIVE   — the real flow in motion against a pretend server and a pretend wallet. The pretend
 *              server hands back a REAL unsigned transaction (stakeWalkthroughTransactions), so the
 *              app's own check genuinely runs; the pretend wallet never signs.
 *
 * Nothing here can reach a real wallet or a real route: the seam replaces all four edges.
 */
import { METEORA_WALKTHROUGH_ROWS } from "./meteoraWalkthroughFixtures";
import { meteoraExitSuggestionId } from "../suggestions/meteoraExitSuggestion";
import { HUBBLE_WALKTHROUGH_ROWS } from "./hubbleWalkthroughFixtures";
import { hubbleExitSuggestionId } from "../suggestions/hubbleExitSuggestion";
import { ORCA_WALKTHROUGH_ROWS } from "./orcaWalkthroughFixtures";
import { orcaExitSuggestionId } from "../suggestions/orcaExitSuggestion";
import type { StakeExecutionSeam } from "../components/stake/stakeExecutionSeam";
import type { StakeFlowPreset } from "../components/stake/StakeFlowSection";
import type { StakeExecutionClientError, StakeExecutionClientResult } from "../suggestions/stakeExecution/stakeExecutionClient";
import { expectedWalletDeltaLamports, type StakeExecutionPlan } from "../suggestions/stakeExecution/stakeExecutionContracts";
import { NATIVE_STAKE_VALIDATOR_NAME, NATIVE_STAKE_VOTE_ACCOUNT, decodeNativeStakeTransaction, nativeStakeNetworkFeeLamports } from "../suggestions/stakeExecution/nativeStakeVerification";
import type { StakeFailureKey } from "../suggestions/stakeExecution/stakeFlow";
import { buildStakeReview, buildStakeRowStakeReview, buildStakeWithdrawReview, buildUnstakeReview, type StakeReviewModelData } from "../suggestions/stakeExecution/stakeReviewModels";
import type { SubmitOutcome } from "../suggestions/swapExecution/submitResolution";
import { buildDemoContributionRail, DEMO_GOAL } from "../suggestions/demoContributionScenario";
import type { RailSuggestions } from "../suggestions/useRailSuggestions";
import type { NativeStakeAccountSummary, WalletPosition } from "../wallet/walletPosition";
import { JITOSOL_MINT, NO_LIVE_MARKET_FIGURES, type LiveMarketFigures } from "../suggestions/marketData/marketDataContracts";
import { DEMO_LIVE_MARKET_FIGURES } from "../suggestions/marketData/demoMarketFigures";
import type { SwapQuoteFetcher } from "../suggestions/swapQuote/swapQuoteClient";
import { demoAssessment } from "../suggestions/swapQuote/demoSwapQuote";
import { SWAP_WSOL } from "../suggestions/swapQuote/swapActionContext";
import {
  WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS, WALKTHROUGH_STAKES, WALKTHROUGH_STAKE_WALLET, WALKTHROUGH_STAKE_WITHDRAW, WALKTHROUGH_UNSTAKES,
  WALKTHROUGH_WITHDRAWABLE_STAKE_ACCOUNTS, type WalkthroughStakeTransaction,
} from "./stakeWalkthroughTransactions";

const PRETEND_SIGNATURE = "5pretendSignatureWalkthroughOnly1111111111111111111111111111111111111111111111111111111";
const SOL_PRICE_USD = 150;
/** Jupiter's validator, as measured 2026-11-30 (Stakewiz). */
const APY_PCT = 4.82;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** A plan as the server would return it for this transaction, expiring 40s from `nowMs`. */
export function walkthroughStakePlan(tx: WalkthroughStakeTransaction, nowMs: number): StakeExecutionPlan {
  const decoded = decodeNativeStakeTransaction(tx.unsignedTransaction);
  const fee = (decoded.ok ? nativeStakeNetworkFeeLamports(decoded.instructions) : null) ?? 5_000n;
  const terms: StakeExecutionPlan["terms"] = {
    kind: tx.kind, validatorName: NATIVE_STAKE_VALIDATOR_NAME, voteAccount: NATIVE_STAKE_VOTE_ACCOUNT,
    amountLamports: tx.amountLamports, rentLamports: tx.rentLamports, stakeAccounts: tx.stakeAccounts,
    networkFeeLamports: fee.toString(), epoch: tx.epoch, epochEndsInSeconds: tx.epochEndsInSeconds, solPriceUsd: SOL_PRICE_USD,
  };
  return {
    planId: "stake_walkthrough",
    actionId: "stake-walkthrough",
    unsignedTransaction: tx.unsignedTransaction,
    terms,
    verification: { simulatedWalletDeltaLamports: (expectedWalletDeltaLamports(terms) ?? 0n).toString(), checkedAt: new Date(nowMs).toISOString(), methodologyVersion: "walkthrough" },
    lastValidBlockHeight: 1,
    builtAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + 40_000).toISOString(),
  };
}

export interface StakeWalkthroughState {
  key: string;
  group: string;
  label: string;
  note: string;
  /** The transaction a frozen state shows, and what a review is built from. */
  tx: WalkthroughStakeTransaction;
  /** unstake reviews: how many of the wallet's stake accounts the review lists (default: all three). */
  listed?: number;
  walletConnected: boolean;
  /** As for Kamino: "ok" — the first attempt reopens the link; "declined" — the first is refused. Absent — no wallet known. */
  relink?: "ok" | "declined";
  /**
   * Show the suggestions rail of a wallet with idle SOL, with the staking card's own review open: the
   * stake is that review's footer, for exactly the amount the card names.
   */
  rail?: boolean;
  /** FROZEN: the confirm step's state. Absent → the review itself. */
  preset?: (plan: StakeExecutionPlan) => StakeFlowPreset;
  /** LIVE: what the pretend server, wallet and chain answer. */
  live?: { plan: "ok" | StakeExecutionClientError; wallet: "approve" | "decline" | "fail"; chain: "confirmed" | "failed" | "never" };
  /** A rail state built under these live market figures instead of the sample ones (what our server would have read). */
  market?: LiveMarketFigures;
  /**
   * Run the rail in Demo Mode: for a card whose review ends in a SWAP (JitoSOL picked by the staking choice), which
   * the stake seam does not cover. Quotes are the live server's (read only); Approve stays disabled.
   */
  demo?: boolean;
  /**
   * The stSOL exit states (2026-12-18): the rail's quotes come from this pretend source, not the live server — and the
   * review's Lido backing is the state's market figures' own (null: the read failed).
   */
  quotes?: SwapQuoteFetcher;
  /** More wallet positions for the rail (an LST exit card's mSOL), and the card whose review opens by itself. */
  extraPositions?: WalletPosition[];
  openId?: string;
  /**
   * The Orca exit states only: build the rail WITH the Orca exit card. In production the card is hidden until Orca is
   * switched on (orcaExecutionDecision.exitCard.enabled, 2026-12-15); here it can still be reviewed.
   */
  orcaExitCardEnabled?: boolean;
  /**
   * Show the Portfolio's own tables with these rows. The staked table is the SAME component the Portfolio
   * uses, so which rows get Unstake / Withdraw is the app's decision, not the gallery's; pressing one
   * runs the real flow against the pretend server and wallet.
   */
  portfolio?: {
    staked: WalletPosition[]; yieldRows: WalletPosition[]; /** The id of a staked row whose stake list is open from the start. */ openStakeList?: string;
    /** The id of a liquid staking token row whose drawer is open from the start. */
    openLstDrawer?: string;
    /** The wallet's own SOL (lamports): with it, the Jupiter row offers Stake More (2026-12-05). */
    walletSolLamports?: string;
    /** Open with the row's Stake More amount screen on screen, holding this text. */
    rowReview?: { text: string };
  };
}

const failed = (failure: StakeFailureKey, signature: string | null = null, availableRaw: string | null = null) => (plan: StakeExecutionPlan): StakeFlowPreset =>
  ({ phase: "failed", plan: signature ? plan : null, failure, signature, ...(availableRaw != null ? { availableRaw } : {}) });
const at = (phase: StakeFlowPreset["phase"], signature: string | null = null) => (plan: StakeExecutionPlan): StakeFlowPreset =>
  ({ phase, plan: phase === "preparing" ? null : plan, failure: null, signature });

const S = WALKTHROUGH_STAKES[0];
const byAccounts = (n: number) => WALKTHROUGH_UNSTAKES.find((t) => sameSet(t.stakeAccounts.map((a) => a.address), WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS.slice(0, n).map((a) => a.address))) as WalkthroughStakeTransaction;
const U1 = byAccounts(1), U3 = byAccounts(3);
const W = WALKTHROUGH_STAKE_WITHDRAW;
const CARD = "Stake: from the suggestion card", FIGURES = "Card: live figures", PORTFOLIO = "Portfolio rows", REVIEW = "Stake: review", STEP = "Stake: confirm step", ENDS = "Stake: endings", UN = "Unstake", WD = "Withdraw", LIVE = "Live (pretend wallet)";
const OK = { plan: "ok", wallet: "approve", chain: "confirmed" } as const;
const ROWT = "Portfolio row: Stake More";
/** Every Sanctum-list / liquid staking token case in one place, for testing (Ashot, 2026-12-15). Shown first on the page. */
export const SANCTUM_GROUP = "Sanctum & liquid staking tokens";
const SG = SANCTUM_GROUP;
/** The Hubble exit card (2026-12-15): listed with the other Hubble states on the page, opened through ?stake=. */
export const HUBBLE_EXIT_GROUP = "Hubble: exit card";
/**
 * The Orca exit card (2026-12-15): listed with the other Orca states on the page, opened through ?stake=, as Hubble's.
 * AMENDED 2026-12-15: in production the card is HIDDEN until Orca is switched on (orcaExecutionDecision.exitCard.enabled);
 * these states pass `orcaExitCardEnabled: true` to the engine so it can still be reviewed here.
 */
export const ORCA_EXIT_GROUP = "Orca: exit card";
/** 60.1 SOL in the wallet: Stake More's Max is 59.9983 SOL (the 0.1 SOL reserve and the account's deposit stay). */
const WALLET_SOL = "60100000000";

/** The stake the rail's card names: 60 SOL in the wallet, less the 0.1 SOL kept for wallet activity. */
const R = WALKTHROUGH_STAKES.find((t) => t.amountLamports === "59900000000") as WalkthroughStakeTransaction;

/* ---- Live market figures, as our server might have read them on other days ---- */
const READ_AT = "2026-11-30T17:00:00.000Z";
const OTHER_DAY: LiveMarketFigures = {
  network: { slotMs: 400, epoch: 1101, epochSeconds: 172_800, observedAt: READ_AT },
  nativeStaking: { voteAccount: NATIVE_STAKE_VOTE_ACCOUNT, apyPct: 5.37, commissionPct: 7.5, rewardEpoch: 1100, observedAt: READ_AT },
  jitoSol: { mint: JITOSOL_MINT, apyPct: 6.02, observedAt: READ_AT },
};
/** A day JitoSOL pays enough more to be the better option: 5.9 x 7.16 = 4.22 against 4.82 x 8.19 = 3.95 (stakingOptionChoice). */
const JITOSOL_DAY: LiveMarketFigures = { ...DEMO_LIVE_MARKET_FIGURES, jitoSol: { mint: JITOSOL_MINT, apyPct: 5.9, observedAt: READ_AT } };
/** 15.82 mSOL held in the wallet at $178: an exit card (mSOL did not pass our safety review). */
const MSOL_HELD = {
  id: "walkthrough-msol", source: "wallet", type: "lst", symbol: "mSOL", name: "Marinade staked SOL", mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
  protocol: "Marinade", amount: "15820000000", uiAmount: 15.82, decimals: 9, icon: "assets/icons/token/msol.svg", detection: "recognized_lst_mint",
  priceUsd: 178, valueUsd: 2816, apy: 6.81,
} as unknown as WalletPosition;
/* ---- Sanctum-list tokens (Sanctum Part 2, 2026-12-14) ---- */
const sanctumHeld = (id: string, symbol: string, name: string, mint: string, program: string, protocol: string | undefined, tokens: number, priceUsd: number, healthy: boolean, apy: number | null, logoUrl: string) => ({
  id, source: "sanctum", type: "lst", symbol, name, mint, ...(protocol ? { protocol } : {}), lstProgram: program, lstPoolHealthy: healthy, ...(logoUrl ? { logoUrl } : {}),
  amount: String(Math.round(tokens * 1e9)), uiAmount: tokens, decimals: 9, detection: "recognized_lst_mint", priceUsd, valueUsd: tokens * priceUsd, apy,
}) as unknown as WalletPosition;
export const HSOL_HELD = sanctumHeld("walkthrough-hsol", "hSOL", "Helius Staked SOL", "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A", "SanctumSpl", "Sanctum", 4.2, 196, true, 6.4, "https://raw.githubusercontent.com/igneous-labs/lst-offchain-metadata/master/hSOL/hSOL.png");
export const BNSOL_HELD = sanctumHeld("walkthrough-bnsol", "BNSOL", "Binance Staked SOL", "BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85", "Spl", undefined, 2.5, 194, false, null, "https://arweave.net/LepI-hea-JrbLMb4L_HpMzaq9k0aHY2-lVSGiBtwvFM?ext=png");
/**
 * stSOL's market, in SOL per stSOL: Jupiter's quote of 1 stSOL on 2026-12-18 (1.11634 SOL), about 13.9% below Lido's
 * backing (1.2963). AMENDED 2026-12-18: stSOL was priced at $228 against SOL at $150 or $175 — 1.52 or 1.30 SOL per
 * stSOL — which showed a made-up "Total cost 72.806%" (?stake=exit-stsol, live quotes) or a sale at full backing
 * (?sanctum=convert-stsol). Every stSOL sample is now priced at this market against its state's own SOL price.
 */
export const STSOL_MARKET_SOL_PER_TOKEN = 1.1163;
const STSOL_LOGO = "https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj/logo.png";
/** stSOL held, priced at its market against a SOL price (150 here; the Sanctum states use their own). */
export const stsolHeldAt = (solPriceUsd: number, tokens = 1.1, id = "walkthrough-stsol"): WalletPosition =>
  sanctumHeld(id, "stSOL", "Lido Staked SOL", "7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj", "Lido", "Lido", tokens, Math.round(solPriceUsd * STSOL_MARKET_SOL_PER_TOKEN * 100) / 100, false, null, STSOL_LOGO);
export const STSOL_HELD = stsolHeldAt(SOL_PRICE_USD);
/** 700 stSOL: a Convert whose price impact is over the 1% ceiling (refused from about 500–600 stSOL, 2026-12-18). */
const STSOL_LARGE = stsolHeldAt(SOL_PRICE_USD, 700, "walkthrough-stsol-large");
/** Lido's backing could not be read: no figure on the card, no row in the review (2026-12-18). */
const NO_BACKING: LiveMarketFigures = { ...DEMO_LIVE_MARKET_FIGURES, lidoBacking: null };

/**
 * The pretend quote source of the stSOL states (2026-12-18): priced from the state's own prices — so a sale of stSOL
 * returns its market, 1.1163 SOL each, never a figure made from mismatched samples. "too_large": no route within our
 * limits, Jupiter's price impact 1.22% (as quoted for 700 stSOL on 2026-12-18) over the 1% ceiling.
 */
export function stsolWalkthroughQuoteFetcher(solPriceUsd: number, answer: "ok" | "too_large" = "ok"): SwapQuoteFetcher {
  return async (action) => {
    const built = demoAssessment(action, Date.now(), { [SWAP_WSOL.mint]: solPriceUsd });
    if (!built) return { ok: false, error: "unavailable" };
    const assessment = { ...built, pairClass: "minor" as const };
    if (answer === "ok") return { ok: true, assessment };
    return {
      ok: true,
      assessment: {
        ...assessment, status: "no_valid_route", selectedProviderId: null, selectionBasis: null, expiresAt: null,
        expectedOutputTokens: null, minimumOutputTokens: null, blockingReasons: ["price_impact_high"],
        candidates: assessment.candidates.map((c) => ({ ...c, priceImpactPct: 1.22, eligible: false, exclusionReasons: ["price_impact_high" as const] })),
      },
    };
  };
}
const DEFIN_HELD = sanctumHeld("walkthrough-definsol", "definSOL", "definSOL", "DEF1NXSZ8Th9n28hYBayrFtx9bj1EwwTiy3mhHEB9oyA", "SanctumSplMulti", "Sanctum", 0.9, 205, true, 6.1, "");
export const INF_HELD = sanctumHeld("walkthrough-inf", "INF", "Infinity", "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", "SPool", "Sanctum", 0.6, 235, false, 7.2, "https://gateway.pinata.cloud/ipfs/bafkreiflz2xxkfn33qjch2wj55bvbn33q3s4mmb6bye5pt3mpgy4t2wg4e");
/** 1.4 bSOL held in the wallet at $205: bSOL re-reviewed at 6.86, not passed (one of the app's four LSTs). */
const BSOL_HELD = {
  id: "walkthrough-bsol", source: "wallet", type: "lst", symbol: "bSOL", name: "BlazeStake Staked SOL", mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1",
  protocol: "BlazeStake", amount: "1400000000", uiAmount: 1.4, decimals: 9, icon: "assets/icons/token/bsol.svg", detection: "recognized_lst_mint",
  priceUsd: 205, valueUsd: 287, apy: 6.5,
} as unknown as WalletPosition;
/** A day on which JupSOL's live rate beats JitoSOL's by enough to win (6.1% vs 5.9%). */
const JUPSOL_DAY: LiveMarketFigures = { ...DEMO_LIVE_MARKET_FIGURES, jitoSol: { mint: JITOSOL_MINT, apyPct: 5.9, observedAt: READ_AT }, jupSol: { mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", apyPct: 6.1, observedAt: READ_AT } };
const RATE_ONLY: LiveMarketFigures = { network: null, nativeStaking: DEMO_LIVE_MARKET_FIGURES.nativeStaking, jitoSol: null };

/* ---- Portfolio rows ---- */
const [A, B, C] = WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS;
const D = WALKTHROUGH_WITHDRAWABLE_STAKE_ACCOUNTS[0];
type Account = { address: string; lamports: string };
const unstakeable = (a: Account): NativeStakeAccountSummary => ({ ...a, action: "unstake", state: "active" });
/** Staked this epoch: it can already be unstaked, and it becomes active when the epoch ends. */
const activating = (a: Account): NativeStakeAccountSummary => ({ ...a, action: "unstake", state: "activating" });
const withdrawable = (a: Account): NativeStakeAccountSummary => ({ ...a, action: "withdraw", state: "inactive" });
const cooling = (a: Account): NativeStakeAccountSummary => ({ ...a, action: "none", cooling: true, state: "deactivating" });
const JUPITER_ROW_ID = `native-stake:${NATIVE_STAKE_VOTE_ACCOUNT}`;
/** The three active stakes, each with its own detail. */
const THREE: NativeStakeAccountSummary[] = [unstakeable(A), unstakeable(B), unstakeable(C)];
const stakeRow = (voteAccount: string, protocol: string, accounts: NativeStakeAccountSummary[] | null): WalletPosition => {
  const listed = accounts ?? [unstakeable(A), unstakeable(B), unstakeable(C)];
  const lamports = listed.reduce((sum, a) => sum + BigInt(a.lamports), 0n);
  const sol = Number(lamports) / 1e9;
  return {
    id: `native-stake:${voteAccount}`, source: "wallet", type: "stake", symbol: "SOL", name: "Staked SOL", decimals: 9, protocol,
    amount: lamports.toString(), uiAmount: sol, priceUsd: SOL_PRICE_USD, valueUsd: sol * SOL_PRICE_USD, apy: APY_PCT, detection: "native_stake",
    icon: "assets/icons/token/sol.svg",
    stake: { voteAccount, stakeAccounts: listed.map((a) => a.address), accountCount: listed.length, ...(accounts ? { accounts } : {}) },
  } as unknown as WalletPosition;
};
const jupiterStake = (accounts: NativeStakeAccountSummary[] | null) => stakeRow(NATIVE_STAKE_VOTE_ACCOUNT, NATIVE_STAKE_VALIDATOR_NAME, accounts);
const otherValidatorStake = (accounts: NativeStakeAccountSummary[]) => stakeRow("Vote111111111111111111111111111111111111111", "Native Stake", accounts);
const JITOSOL_ROW = {
  id: "walkthrough-jitosol", source: "jito", type: "lst", symbol: "jitoSOL", name: "Jito Staked SOL", mint: JITOSOL_MINT, protocol: "Jito",
  amount: "15820000000", uiAmount: 15.82, decimals: 9, icon: "assets/icons/token/jitosol.svg", detection: "recognized_lst_mint", priceUsd: 178, valueUsd: 2816, apy: 4.92,
} as unknown as WalletPosition;
const yieldRow = (id: string, name: string, usd: number, apy: number | null): WalletPosition => ({
  id, source: "kamino", type: "protocol", symbol: "USDC", name, protocol: "Kamino", amount: String(usd * 1e6), uiAmount: usd, decimals: 6,
  icon: "assets/icons/token/usdc.svg", detection: "protocol_api", priceUsd: 1, valueUsd: usd, ...(apy != null ? { apy } : {}),
}) as unknown as WalletPosition;
const YIELD_ROWS: WalletPosition[] = [
  yieldRow("walkthrough-kamino-usdc", "Kamino USDC", 4200, 4.17),
  yieldRow("walkthrough-vault-agreed", "Steakhouse USDC", 2500, 3.94),
  yieldRow("walkthrough-vault-disagree", "Another USDC Vault", 1800, null),
];

/** Meteora LP rows (2026-12-11): fees earned in place of an APY — priced, unpriced, and DAMM v1 (none to show). */
const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const meteoraRow = (id: string, name: string, sol: number, usdc: number, fees: WalletPosition["feesEarned"] | undefined): WalletPosition => ({
  id, source: "meteora", type: "protocol", symbol: "SOL/USDC", name, protocol: "Meteora", amount: `${sol} SOL + ${usdc} USDC`,
  legs: [{ mint: SOL_MINT, uiAmount: sol, side: "long" }, { mint: USDC_MINT, uiAmount: usdc, side: "long" }],
  detection: "protocol_api", valueUsd: sol * SOL_PRICE_USD + usdc, apy: null, ...(fees ? { feesEarned: fees } : {}),
}) as unknown as WalletPosition;
const METEORA_ROWS: WalletPosition[] = [
  meteoraRow("meteora-dlmm-walkthrough", "Meteora DLMM", 4.2, 610, { legs: [{ mint: SOL_MINT, uiAmount: 0.031 }, { mint: USDC_MINT, uiAmount: 7.94 }], valueUsd: 0.031 * SOL_PRICE_USD + 7.94 }),
  meteoraRow("meteora-damm-v2-walkthrough", "Meteora DAMM v2", 1.5, 220, { legs: [{ mint: SOL_MINT, uiAmount: 0.002 }, { mint: USDC_MINT, uiAmount: 0.41 }], valueUsd: null }),
  meteoraRow("meteora-damm-walkthrough", "Meteora DAMM", 0.8, 120, undefined),
];

export const STAKE_STATES: StakeWalkthroughState[] = [
  { key: "card", group: CARD, label: "Card → review → Stake", note: "A wallet with 60 idle SOL and a funded Safety Buffer. The card is the engine’s own; its review ends in Stake for exactly the amount it names, and lists Jito as another option with a link out. Press Stake, then Approve.", tx: R, walletConnected: true, rail: true, live: OK },
  { key: "card-relink", group: CARD, label: "Card: after a refresh", note: "The same, signed in but with the wallet link gone. Stake is a normal button: pressing it reopens the link and carries on.", tx: R, walletConnected: false, relink: "ok", rail: true, live: OK },
  { key: "card-decline", group: CARD, label: "Card: declined in wallet", note: "The pretend wallet declines the stake.", tx: R, walletConnected: true, rail: true, live: { plan: "ok", wallet: "decline", chain: "confirmed" } },

  { key: "card-other-day", group: FIGURES, label: "Other figures", note: "The same wallet on a day our server read different figures: a 5.37% rate, 7.5% commission and a 2-day epoch. Nothing on the card or in its review is written in — every number follows the reading.", tx: R, walletConnected: true, rail: true, market: OTHER_DAY },
  { key: "card-jitosol", group: FIGURES, label: "JitoSOL is the better option", note: "Our server read 4.82% for native staking and 5.9% for JitoSOL. The staking choice weighs each APY by its safety score (8.19 and 7.08): 3.95 against 4.18, so the card suggests JitoSOL, not an \u201cor\u201d. Its review ends in Stake, which runs the ordinary swap (SOL \u2192 JitoSOL) for exactly the amount the card names. Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, market: JITOSOL_DAY, demo: true },
  { key: "exit-sanctum", group: SG, label: "Exit card: Validator LST (hSOL)", note: "The wallet holds 4.2 hSOL ($823), one of Sanctum's validator LSTs. It was assessed as part of Sanctum's validator token group (7.05), which did not pass (only the top two pass), so a card suggests converting the whole position to SOL. Convert to SOL runs the ordinary swap (hSOL \u2192 SOL). Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [HSOL_HELD], openId: "lst_exit_he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A" },
  { key: "exit-stsol", group: SG, label: "Exit card: stSOL held", note: "The wallet holds 1.1 stSOL ($184 — its market, 1.1163 SOL each, SOL at $150). Lido's withdrawals don't work, so selling is the only way out, about 14% below Lido's backing (1.2963 SOL, the sample reading of 2026-12-18): the card says so, with “Below Lido’s backing: about 14%” (hover it), no score (Not reviewed) and stSOL's own logo. Convert to SOL: the review shows “Below Lido’s backing — ~14% (~0.199 SOL)” after Total cost. Demo Mode: pretend quotes at that market, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [STSOL_HELD], openId: "lst_exit_7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj", quotes: stsolWalkthroughQuoteFetcher(SOL_PRICE_USD) },
  { key: "exit-stsol-no-backing", group: SG, label: "Exit card: stSOL, backing not read", note: "The same wallet on a day our server could not read Lido's backing: no figure, never an old one. The card's text drops its percentage (“…the only way out is to sell, for less SOL than backs your stSOL…”), and Convert to SOL's review has no “Below Lido’s backing” row. Demo Mode, pretend quotes.", tx: R, walletConnected: true, rail: true, demo: true, market: NO_BACKING, extraPositions: [STSOL_HELD], openId: "lst_exit_7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj", quotes: stsolWalkthroughQuoteFetcher(SOL_PRICE_USD) },
  { key: "exit-stsol-too-large", group: SG, label: "Exit card: stSOL, too large to convert", note: "The wallet holds 700 stSOL. Press Convert to SOL: the card converts the whole balance, and no route is within our limits (price impact 1.22%, over 1%). The banner under the description: “Converting now would cost too much” — “Selling this much stSOL at once would cost about 1.22% of its value, above our 1% limit.” Demo Mode, pretend quotes.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [STSOL_LARGE], openId: "lst_exit_7dHbWXmci3dT8UFYWYZweBLXgycu7Y3iL6trKn1Y7ARj", quotes: stsolWalkthroughQuoteFetcher(SOL_PRICE_USD, "too_large") },
  { key: "exit-multi", group: SG, label: "Exit card: Multi-validator LST (definSOL)", note: "0.9 definSOL ($185), one of Sanctum's multi-validator LSTs: no review of its own, shown under its group (6.83, not passed). Sanctum's logo on the card; definSOL's own logo is on an address outside the approved icon hosts, so its rows use the generic icon. Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [DEFIN_HELD], openId: "lst_exit_DEF1NXSZ8Th9n28hYBayrFtx9bj1EwwTiy3mhHEB9oyA" },
  { key: "exit-bnsol", group: SG, label: "Exit card: Independent stake-pool LST (BNSOL)", note: "2.5 BNSOL ($485), on the standard stake-pool program (not Sanctum's): shown under the Independent stake-pool LSTs group (6.87, not passed), with the generic icon rather than Sanctum's. Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [BNSOL_HELD], openId: "lst_exit_BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85" },
  { key: "exit-inf", group: SG, label: "Exit card: INF", note: "0.6 INF ($141): INF has its own review (6.02, Aug 11, 2026, not passed), so its card uses that score and reason, not a group's. Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [INF_HELD], openId: "lst_exit_5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm" },
  { key: "exit-bsol", group: SG, label: "Exit card: bSOL (re-reviewed)", note: "1.4 bSOL ($287): bSOL's December re-review is 6.86, not passed. The Safety review tooltip is the new short reason. Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [BSOL_HELD], openId: "lst_exit_bsol" },
  { key: "exit-several", group: SG, label: "Exit cards: several tokens held", note: "The wallet holds mSOL ($2,816), hSOL ($823), BNSOL ($485), bSOL ($287) and stSOL ($184): one card each, largest first, in the rail. Keep one and the others stay.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [MSOL_HELD, HSOL_HELD, BNSOL_HELD, BSOL_HELD, STSOL_HELD] },
  { key: "exit-all", group: SG, label: "Smith AI Suggestions: every exit card", note: "Every liquid staking token that didn't pass, held at once — mSOL, hSOL, BNSOL, bSOL, stSOL, definSOL and INF: one card each in Smith AI Suggestions, largest first, each with its own logo (definSOL falls back to Sanctum's). Nothing opens by itself; press Review on any card.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [MSOL_HELD, HSOL_HELD, BNSOL_HELD, BSOL_HELD, STSOL_HELD, DEFIN_HELD, INF_HELD] },
  { key: "card-jupsol", group: SG, label: "Staking card: JupSOL is the better option", note: "Our server read 4.82% for native staking, 5.9% for JitoSOL and 6.1% for JupSOL. Weighed by each one's safety score (8.19, 7.08, 7.07), JupSOL wins: the card says \u201cStake SOL with JupSOL\u201d, and the Safety review tooltip names native staking and JitoSOL as the options it was weighed against. Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, market: JUPSOL_DAY, demo: true },
  { key: "exit-msol", group: CARD, label: "Exit card: mSOL held", note: "The wallet also holds 15.82 mSOL ($2,816). mSOL did not pass our safety review (6.34), so a card suggests converting the whole position to SOL. Its review: Keep (1 day, 1 week, 1 month, Forever) beside Convert to SOL, which runs the ordinary swap (mSOL \u2192 SOL). Demo Mode: live quotes, Approve disabled.", tx: R, walletConnected: true, rail: true, demo: true, extraPositions: [MSOL_HELD], openId: "lst_exit_msol" },
  { key: "exit-meteora", group: CARD, label: "Exit card: Meteora position", note: "The wallet also holds a Meteora SOL/USDC position worth $1,240. Meteora did not pass our safety review (5.83), so a card suggests withdrawing all of it. Its review: Keep (1 day, 1 week, 1 month, Forever) beside Withdraw All, which goes straight to the review of the full withdrawal (Position: Closes) and Approve. A pretend Meteora server and wallet: nothing is sent.", tx: R, walletConnected: true, rail: true, extraPositions: [METEORA_WALKTHROUGH_ROWS[0]], openId: meteoraExitSuggestionId(METEORA_WALKTHROUGH_ROWS[0].lpPosition!.position) },
  { key: "hubble-exit-close", group: HUBBLE_EXIT_GROUP, label: "Exit card: close a loan", note: "The wallet also has a Hubble loan: 190.5 USDH owed against 3 SOL + 1 mSOL, at 15% a year. Hubble did not pass our safety review (4.05), so a card suggests closing the loan. Its review: Debt (with the rate), Collateral, Safety review “4.05 / 10” · “Not passed” (the review’s short reason in the tooltip), then Keep (1 day, 1 week, 1 month, Forever) beside Close Loan, which goes straight to the review of the one transaction (50 USDH held, the rest converted from USDC, every token back) and Approve. A pretend Hubble server and wallet: nothing is sent.", tx: R, walletConnected: true, rail: true, extraPositions: [HUBBLE_WALKTHROUGH_ROWS[0]], openId: hubbleExitSuggestionId(HUBBLE_WALKTHROUGH_ROWS[0].hubbleLoan!.metadata) },
  { key: "hubble-exit-withdraw", group: HUBBLE_EXIT_GROUP, label: "Exit card: collateral only", note: "A repaid Hubble loan with 2.5 SOL still deposited, earning nothing: the card suggests withdrawing all of it. Keep beside Withdraw All, which goes straight to the review (2.5 SOL back, unwrapped to SOL in the same transaction) and Approve. A pretend Hubble server and wallet: nothing is sent.", tx: R, walletConnected: true, rail: true, extraPositions: [HUBBLE_WALKTHROUGH_ROWS[1]], openId: hubbleExitSuggestionId(HUBBLE_WALKTHROUGH_ROWS[1].hubbleLoan!.metadata) },
  { key: "orca-exit", group: ORCA_EXIT_GROUP, label: "Exit card: Orca position", note: "The wallet also holds an Orca SOL/USDC position, in range, with unclaimed fees. Orca did not pass our safety review (6.71), so a card suggests withdrawing all of it. Its review: You hold, Safety review \u201c6.71 / 10\u201d \u00b7 \u201cNot passed\u201d (a short reason in the tooltip), Unclaimed fees, then Keep (1 day, 1 week, 1 month, Forever) beside Withdraw All, which goes straight to the review of the full withdrawal (each token with its fees, Position: Closes, the deposit returned) and Approve. Smith AI never suggests adding. In production this card is hidden until Orca is switched on; this page shows it for review. A pretend Orca server and wallet: nothing is sent.", tx: R, walletConnected: true, rail: true, orcaExitCardEnabled: true, extraPositions: [ORCA_WALKTHROUGH_ROWS[0]], openId: orcaExitSuggestionId(ORCA_WALKTHROUGH_ROWS[0].orcaPosition!.position) },
  { key: "orca-exit-out-of-range", group: ORCA_EXIT_GROUP, label: "Exit card: out of range", note: "An Orca SOL/USDC position whose range is above today\u2019s price: it holds only SOL and earns no fees. The card names only the token it holds (its SOL, never \u201c0 USDC\u201d); Withdraw All goes straight to the review. In production this card is hidden until Orca is switched on; this page shows it for review. A pretend Orca server and wallet: nothing is sent.", tx: R, walletConnected: true, rail: true, orcaExitCardEnabled: true, extraPositions: [ORCA_WALKTHROUGH_ROWS[1]], openId: orcaExitSuggestionId(ORCA_WALKTHROUGH_ROWS[1].orcaPosition!.position) },
  { key: "orca-exit-none", group: ORCA_EXIT_GROUP, label: "No card: locked or bundled", note: "The wallet holds only a locked Orca position and a bundled one. The app cannot withdraw either (their rows keep Manage, for Orca\u2019s own site), so Smith AI shows no Orca card: a button that could only be refused is not offered. (Built as if Orca were switched on; in production no Orca card is shown at all until then.)", tx: R, walletConnected: true, rail: true, orcaExitCardEnabled: true, extraPositions: [ORCA_WALKTHROUGH_ROWS[2], ORCA_WALKTHROUGH_ROWS[3]] },
  { key: "card-no-epoch", group: FIGURES, label: "Rate only", note: "Our server has the validator’s rate but not the epoch’s length. The card is shown; “Unstake” reads “Next epoch” and the tooltip names no duration.", tx: R, walletConnected: true, rail: true, market: RATE_ONLY },
  { key: "card-no-rate", group: FIGURES, label: "No live rate", note: "Our server has no rate for the validator (unreachable, or its reading is older than a day and a half). The card is still shown, but it says the live rate isn’t available: no APY, no yearly estimate, no stale or written-in number. Its review ends in “Stake on Jupiter”, which opens Jupiter’s own staking page in a new tab — there is no in-app stake without a rate.", tx: R, walletConnected: true, rail: true, market: NO_LIVE_MARKET_FIGURES },

  { key: "p-sanctum", group: SG, label: "Rows: Add and Convert, logos, Manage", note: "Three tokens from Sanctum's list. Each row's More menu offers Convert to SOL. Add works on hSOL, whose pool checked out on this read; on BNSOL it is greyed (pool not confirmed) and on stSOL greyed because Lido takes no deposits — hover it for why. No Manage link on BNSOL or stSOL: app.sanctum.so is not where they are managed. Click a token row: the same drawer as staked SOL, with one row — the holding — and its More menu.", tx: U1, walletConnected: true, portfolio: { staked: [HSOL_HELD, BNSOL_HELD, STSOL_HELD, JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: "5000000000" } },
  { key: "p-sanctum-drawer", group: SG, label: "Row drawer: a token holding", note: "Clicking a liquid staking token row opens the same drawer as staked SOL (open here from the start): the token's logo and name, Total / Value / APY, then one row — the holding, its value and the token's address (Solscan) — with its More menu (Add, Convert to SOL). Choosing one opens the amount screen; the drawer comes back when it closes.", tx: U1, walletConnected: true, portfolio: { staked: [HSOL_HELD, BNSOL_HELD, STSOL_HELD, JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: "5000000000", openLstDrawer: "walkthrough-hsol" } },
  { key: "p-sanctum-no-sol", group: SG, label: "Rows: Add with too little SOL", note: "The same rows with 0.12 SOL in the wallet: Add is greyed on every token — hover it for why (the SOL needed, 0.1 SOL stays for fees). Convert to SOL still works.", tx: U1, walletConnected: true, portfolio: { staked: [HSOL_HELD, BNSOL_HELD, STSOL_HELD, JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: "120000000" } },
  { key: "p-unstake", group: PORTFOLIO, label: "Unstake (3 accounts)", note: "Staked SOL with Jupiter’s validator in three stake accounts. No row has buttons: open the row’s More menu (⋮). It offers Unstake, which opens the picker; carry on — the pretend wallet approves. Rows with nothing to do in the app offer Manage there instead.", tx: U3, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A), unstakeable(B), unstakeable(C)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  { key: "p-unstake-one", group: PORTFOLIO, label: "Unstake (1 account)", note: "A single stake account: Unstake, in the row’s More menu, opens a review with nothing to choose.", tx: U1, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  { key: "p-withdraw", group: PORTFOLIO, label: "Withdraw", note: "Stake that was unstaked earlier and has finished cooling down. The row’s More menu offers Withdraw; it returns the SOL to the wallet.", tx: W, walletConnected: true, portfolio: { staked: [jupiterStake([withdrawable(D)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  { key: "p-both", group: PORTFOLIO, label: "Unstake and Withdraw", note: "Two accounts still staked, one cooled down, one still cooling. The More menu offers both Unstake and Withdraw; each lists only the accounts it can act on, and the cooling one is in neither. Beside the menu, one blue chip — the Top Pick chip’s look — says “2 updates” (unstaking, ready to withdraw); click it for the stake list.", tx: U1, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A), unstakeable(B), cooling(C), withdrawable(D)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  { key: "p-cooling", group: PORTFOLIO, label: "Still cooling down", note: "Unstaked this epoch: nothing can be done until the epoch ends. The row’s one chip says “Unstaking ~14 hours” — one kind of update, so its own words — in the Top Pick chip’s blue; click it for the stake list. With nothing else available the More button is shown disabled: it offers nothing, not even Manage.", tx: U1, walletConnected: true, portfolio: { staked: [jupiterStake([cooling(A)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  // ---- The row's own Stake More, typed (Ashot, 2026-12-05: "the same as Kamino"); Unstake keeps the picker ----
  { key: "row-menu", group: ROWT, label: "The row’s More menu", note: "The Jupiter row as the Portfolio shows it, with 60.1 SOL in the wallet. Open its More menu (⋮): Stake More (an amount field), Unstake (the picker of whole stakes, as before) and Withdraw for the stake that has cooled down. In Stake More type 12.4 and press Stake — it prepares in place and the pretend wallet approves.", tx: S, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A), unstakeable(B), unstakeable(C), withdrawable(D)]), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: WALLET_SOL } },
  { key: "row-menu-unusable", group: ROWT, label: "More menu — Stake More unavailable", note: "0.09 SOL in the wallet: under 1 SOL once the 0.1 SOL reserve stays. Open the More menu: Stake More is greyed, not hidden — hover it (or arrow to it) and a tooltip says why and how much SOL it takes. Unstake still opens the picker.", tx: U3, walletConnected: true, portfolio: { staked: [jupiterStake(THREE), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: "90600000" } },
  { key: "row-stake", group: ROWT, label: "Stake More — empty", note: "More menu → Stake More. The field has focus; “Available” already leaves out the 0.1 SOL reserve and the new stake account’s deposit. Stake stays disabled until there is an amount. Estimated APY, Est. earnings, Starts earning and Stays in your wallet are always there (“—” until they apply).", tx: S, walletConnected: true, portfolio: { staked: [jupiterStake(THREE), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: WALLET_SOL, rowReview: { text: "" } } },
  { key: "row-stake-typed", group: ROWT, label: "Stake More — 12.4 SOL", note: "A usable amount: the dollar value under the field and the yearly estimate at the validator’s APY. Press Stake: “Preparing Stake”, then “Waiting for Wallet” and “Confirming” — no review step — and the pretend wallet approves.", tx: S, walletConnected: true, live: OK, portfolio: { staked: [jupiterStake(THREE), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: WALLET_SOL, rowReview: { text: "12.4" } } },
  { key: "row-stake-max", group: ROWT, label: "Stake More — press Max", note: "Press Max: 59.9983 SOL — the wallet’s 60.1 SOL less the 0.1 SOL reserve and the account’s deposit, rounded down. (The pretend server has no transaction for that amount, so pressing Stake ends on “Couldn’t prepare”.)", tx: S, walletConnected: true, portfolio: { staked: [jupiterStake(THREE), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: WALLET_SOL, rowReview: { text: "" } } },
  { key: "row-stake-too-much", group: ROWT, label: "Stake More — into the reserve", note: "60 SOL would dip into the 0.1 SOL kept for fees. Stake stays disabled; the line under the field says how much can be staked and why.", tx: S, walletConnected: true, portfolio: { staked: [jupiterStake(THREE), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: WALLET_SOL, rowReview: { text: "60" } } },
  { key: "row-stake-below-min", group: ROWT, label: "Stake More — under 1 SOL", note: "Solana’s minimum stake is 1 SOL. Stake stays disabled; the line under the field says so.", tx: S, walletConnected: true, portfolio: { staked: [jupiterStake(THREE), JITOSOL_ROW], yieldRows: YIELD_ROWS, walletSolLamports: WALLET_SOL, rowReview: { text: "0.5" } } },
  { key: "p-stakes", group: PORTFOLIO, label: "Stake list: every status", note: "Click a staked SOL row and a drawer opens with every stake behind it (open here from the start). Three cards on top (Total in whole SOL, Value, APY), then each stake: its amount in bold over its value and the start and end of its address, with its status beside them — Active, Activating, Unstaking or Ready to withdraw. Hover an Activating or Unstaking chip (or Tab to it) for when: “Active in ~14 hours”, “Ready in ~14 hours” — the time left in the current epoch. Each stake has its own More button (⋮): Unstake for a staked one, Withdraw for one that is ready, disabled while it is unstaking. Choosing one opens that stake’s review — the list steps aside and comes back when the review closes. Close it and click the row to open it again; the JitoSOL row has no stakes and does not open. With stakes activating, unstaking and ready to withdraw, the row’s one chip reads “3 updates” (three kinds of update); clicking it opens this list too.", tx: U1, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A), activating(B), cooling(C), withdrawable(D)]), JITOSOL_ROW], yieldRows: YIELD_ROWS, openStakeList: JUPITER_ROW_ID } },
  { key: "p-stakes-new", group: PORTFOLIO, label: "Stake list: newly staked", note: "Right after a first stake: one stake, Activating; hover the chip for when it becomes active. The row itself says so too: its one chip reads “Activating ~14 hours”, in the Top Pick chip’s blue (close the list to see it). This is what was missing on 2026-12-01 — the row alone could not say the SOL was not active yet.", tx: U1, walletConnected: true, portfolio: { staked: [jupiterStake([activating(A)]), JITOSOL_ROW], yieldRows: YIELD_ROWS, openStakeList: JUPITER_ROW_ID } },
  { key: "p-other-validator", group: PORTFOLIO, label: "Another validator", note: "Stake with a validator we have not approved: no in-app Unstake or Withdraw, even though the accounts could be unstaked. (This sample row has no page to manage it on, so it has no More button at all.)", tx: U1, walletConnected: true, portfolio: { staked: [otherValidatorStake([unstakeable(A), withdrawable(D)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  { key: "p-no-detail", group: PORTFOLIO, label: "Before the server update", note: "What production shows until the backend sends each stake account’s detail: the staked row’s More menu offers Manage only.", tx: U1, walletConnected: true, portfolio: { staked: [jupiterStake(null), JITOSOL_ROW], yieldRows: YIELD_ROWS } },
  { key: "p-meteora-fees", group: PORTFOLIO, label: "Meteora: fees earned", note: "Three Meteora pool positions in Yield Strategies. An LP position has no steady APY, so its APY cell shows the fees it has earned and not yet claimed: the DLMM row priced ($12.59, with an info icon: \u201cUnclaimed fees\u201d), the DAMM v2 row with a fee token our prices do not cover (\u201c\u2014\u201d, never a partial sum), and the older DAMM row, which adds its fees into the position itself, with nothing to show.", tx: U3, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A), unstakeable(B), unstakeable(C)])], yieldRows: [...YIELD_ROWS, ...METEORA_ROWS] } },
  { key: "p-apy", group: PORTFOLIO, label: "APYs on the rows", note: "Staking APYs as measured (native stake 4.82%, JitoSOL 4.92%), the Kamino USDC position at Kamino’s own rate, a Kamino vault whose published APY the SDK agrees with (3.94%), and one where they disagree — that row shows “—”, never one of the two numbers.", tx: U3, walletConnected: true, portfolio: { staked: [jupiterStake([unstakeable(A), unstakeable(B), unstakeable(C)]), JITOSOL_ROW], yieldRows: YIELD_ROWS } },

  { key: "review", group: REVIEW, label: "Review", note: "The stake’s review, ending in Stake. In the app this footer sits under the suggestion’s own review.", tx: S, walletConnected: true },
  { key: "review-no-wallet", group: REVIEW, label: "No wallet known", note: "No wallet is known here to reconnect to. The primary button offers Connect Wallet instead of Stake.", tx: S, walletConnected: false },
  { key: "review-relink", group: REVIEW, label: "After a refresh", note: "Signed in, but the wallet link is gone. Stake is a normal button: pressing it reopens the link, spinning in place, and carries on to the confirm step.", tx: S, walletConnected: false, relink: "ok", live: OK },
  { key: "review-relink-declined", group: REVIEW, label: "Reconnect declined", note: "The wallet declines the first request. Stake is replaced by Reconnect Wallet; press it and the link opens, and Stake returns.", tx: S, walletConnected: false, relink: "declined", live: OK },

  { key: "preparing", group: STEP, label: "Preparing", note: "The transaction is being built, checked and simulated.", tx: S, walletConnected: true, preset: at("preparing") },
  { key: "ready", group: STEP, label: "Ready to approve", note: "Exact terms. The stake account’s rent has its own line: it is not a fee, and it comes back on withdrawal.", tx: S, walletConnected: true, preset: at("ready") },
  { key: "wallet", group: STEP, label: "Waiting for Wallet", note: "The wallet has been asked. Cancel is gone: nothing here can cancel it.", tx: S, walletConnected: true, preset: at("awaiting_wallet") },
  { key: "confirming", group: STEP, label: "Confirming", note: "Sent. Waiting for the chain.", tx: S, walletConnected: true, preset: at("confirming", PRETEND_SIGNATURE) },
  { key: "completed", group: STEP, label: "Complete", note: "Staked. It says when the stake starts earning.", tx: S, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },

  { key: "declined", group: ENDS, label: "Declined in wallet", note: "Review Stake returns to the confirm step with fresh terms. Close beside it.", tx: S, walletConnected: true, preset: failed("declined") },
  { key: "expired", group: ENDS, label: "Timed out", note: "Not approved within 40 seconds.", tx: S, walletConnected: true, preset: failed("expired") },
  { key: "unavailable", group: ENDS, label: "Couldn’t prepare", note: "The server did not answer, or the transaction did not pass the server’s checks.", tx: S, walletConnected: true, preset: failed("unavailable") },
  { key: "no-sol", group: ENDS, label: "Not enough SOL", note: "The wallet cannot cover the stake, its rent and the fee: the sentence states the amount asked for and the SOL found (here 0.363412345 SOL, shown to four decimals, rounded down).", tx: S, walletConnected: true, preset: failed("insufficient_sol", null, "363412345") },
  { key: "below-min", group: ENDS, label: "Below the minimum", note: "Solana’s minimum for one stake is 1 SOL. The card is not offered below it, so this is a backstop.", tx: S, walletConnected: true, preset: failed("below_minimum") },
  { key: "not-verified", group: ENDS, label: "Couldn’t verify", note: "The app’s own check refused the plan. The wallet was never asked.", tx: S, walletConnected: true, preset: failed("verification_failed") },
  { key: "not-sent", group: ENDS, label: "Wasn’t sent", note: "The wallet errored before sending.", tx: S, walletConnected: true, preset: failed("submit_failed") },
  { key: "failed", group: ENDS, label: "Failed on chain", note: "The chain ran it and rejected it. The link is the only way to see what happened.", tx: S, walletConnected: true, preset: failed("reverted", PRETEND_SIGNATURE) },
  { key: "signed-late", group: ENDS, label: "Signed too late", note: "Approved in the wallet after the transaction’s life (about half a minute) had run out — a slow hardware-wallet approval. It never reached the chain: nothing moved, there is no link, and Try Again starts over. Found on a real Ledger, 2026-12-01.", tx: S, walletConnected: true, preset: failed("not_landed", PRETEND_SIGNATURE) },
  { key: "timeout", group: ENDS, label: "Awaiting confirmation", note: "We stopped watching; it may still land. No Try Again — a second stake must be a fresh decision.", tx: S, walletConnected: true, preset: failed("confirm_timeout", PRETEND_SIGNATURE) },

  { key: "u-review", group: UN, label: "Review — choose stake", note: "A wallet with three stake accounts. Nothing is ticked to begin with and Unstake waits, greyed; tick any, then Unstake, then Approve. Each is unstaked in full — no amount is typed.", tx: U3, walletConnected: true, live: OK },
  { key: "u-review-one", group: UN, label: "Review — one stake", note: "A wallet with a single stake account: there is nothing to choose, so it is simply stated.", tx: U1, listed: 1, walletConnected: true, live: OK },
  { key: "u-ready", group: UN, label: "Ready to approve", note: "One stake account. It says when the SOL will be ready to withdraw.", tx: U1, listed: 1, walletConnected: true, preset: at("ready") },
  { key: "u-ready-three", group: UN, label: "Ready — three accounts", note: "Three stake accounts in one transaction: the total, and how many.", tx: U3, walletConnected: true, preset: at("ready") },
  { key: "u-completed", group: UN, label: "Unstake started", note: "Titled “Started”, not “Complete”: the SOL is still cooling down and has to be withdrawn afterwards.", tx: U3, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },
  { key: "u-already", group: UN, label: "Already unstaking", note: "The stake was unstaked elsewhere since the page loaded.", tx: U1, listed: 1, walletConnected: true, preset: failed("already_unstaking") },
  { key: "u-locked", group: UN, label: "Stake is locked", note: "A stake account with a lockup still in force.", tx: U1, listed: 1, walletConnected: true, preset: failed("locked") },
  { key: "u-not-found", group: UN, label: "Couldn’t find this stake", note: "The account is gone, or this wallet cannot withdraw it.", tx: U1, listed: 1, walletConnected: true, preset: failed("not_your_stake_account") },
  { key: "u-no-sol", group: UN, label: "Not enough SOL for the fee", note: "A wallet with no SOL left for the network fee.", tx: U1, listed: 1, walletConnected: true, preset: failed("insufficient_sol", null, "1200") },
  { key: "u-declined", group: UN, label: "Declined in wallet", note: "", tx: U1, listed: 1, walletConnected: true, preset: failed("declined") },
  { key: "u-failed", group: UN, label: "Failed on chain", note: "", tx: U1, listed: 1, walletConnected: true, preset: failed("reverted", PRETEND_SIGNATURE) },

  { key: "w-review", group: WD, label: "Review", note: "A cooled-down stake account. Withdraw returns all of it to the wallet. Press Withdraw, then Approve.", tx: W, walletConnected: true, live: OK },
  { key: "w-ready", group: WD, label: "Ready to approve", note: "The amount is the account’s whole balance — its stake and its rent together.", tx: W, walletConnected: true, preset: at("ready") },
  { key: "w-completed", group: WD, label: "Complete", note: "", tx: W, walletConnected: true, preset: at("confirmed", PRETEND_SIGNATURE) },
  { key: "w-cooling", group: WD, label: "Not ready yet", note: "The stake is still cooling down — the epoch has not ended.", tx: W, walletConnected: true, preset: failed("cooling_down") },
  { key: "w-failed", group: WD, label: "Failed on chain", note: "", tx: W, walletConnected: true, preset: failed("reverted", PRETEND_SIGNATURE) },

  { key: "live", group: LIVE, label: "Stake, start to finish", note: "Press Stake, then Approve. The pretend wallet approves; the pretend chain confirms.", tx: S, walletConnected: true, live: OK },
  { key: "live-decline", group: LIVE, label: "Decline in wallet", note: "The pretend wallet declines.", tx: S, walletConnected: true, live: { plan: "ok", wallet: "decline", chain: "confirmed" } },
  { key: "live-revert", group: LIVE, label: "Fails on chain", note: "The pretend chain rejects it.", tx: S, walletConnected: true, live: { plan: "ok", wallet: "approve", chain: "failed" } },
  { key: "live-down", group: LIVE, label: "Server unavailable, then Try Again", note: "The first request fails; Try Again succeeds.", tx: S, walletConnected: true, live: { plan: "unavailable", wallet: "approve", chain: "confirmed" } },
  { key: "live-no-sol", group: LIVE, label: "Not enough SOL", note: "The pretend server refuses: the wallet holds 0.3634 SOL.", tx: S, walletConnected: true, live: { plan: "insufficient_sol", wallet: "approve", chain: "confirmed" } },
];

export function stakeWalkthroughReview(state: StakeWalkthroughState): StakeReviewModelData {
  const id = "stake-walkthrough";
  if (state.tx.kind === "stake") return buildStakeReview({ id, amountLamports: state.tx.amountLamports, apyPct: APY_PCT, solPriceUsd: SOL_PRICE_USD });
  if (state.tx.kind === "unstake") {
    // A frozen state lists exactly the accounts its transaction names; a review lists the wallet's.
    const accounts = state.preset ? state.tx.stakeAccounts : WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS.slice(0, state.listed ?? WALKTHROUGH_ACTIVE_STAKE_ACCOUNTS.length);
    return buildUnstakeReview({ id, accounts, solPriceUsd: SOL_PRICE_USD, epochSeconds: DEMO_LIVE_MARKET_FIGURES.network?.epochSeconds ?? null }) as StakeReviewModelData;
  }
  return buildStakeWithdrawReview({ id, accounts: WALKTHROUGH_WITHDRAWABLE_STAKE_ACCOUNTS, solPriceUsd: SOL_PRICE_USD }) as StakeReviewModelData;
}

/**
 * The rail of a wallet with idle SOL and a funded Safety Buffer — built by the REAL pipeline, so the
 * staking card, its amount and the stake it carries are what the engine produces, not a mock-up.
 */
export function buildStakeWalkthroughRail(market?: LiveMarketFigures, extra: WalletPosition[] = [], review?: { orcaExitCardEnabled?: boolean }, solPriceUsd = SOL_PRICE_USD): RailSuggestions {
  // `solPriceUsd`: the Sanctum states price SOL at their own $175 (2026-12-18), so their stSOL card reads its market.
  const sol = { id: "sol", source: "wallet", type: "native", symbol: "SOL", name: "Solana", amount: String(60 * 1e9), uiAmount: 60, decimals: 9, priceUsd: solPriceUsd, valueUsd: 60 * solPriceUsd, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  const usdc = { id: "usdc", source: "wallet", type: "token", symbol: "USDC", name: "USD Coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "6000000000", uiAmount: 6000, decimals: 6, priceUsd: 1, valueUsd: 6000, detection: "direct_wallet_balance" } as unknown as WalletPosition;
  return buildDemoContributionRail(DEMO_GOAL, [sol, usdc, ...extra], undefined, market, undefined, review);
}

/** The edges, all pretend. A frozen state never calls them; a live one gets its scripted answers. */
export function stakeWalkthroughSeam(state: StakeWalkthroughState, link?: { linked: boolean; attempts: { current: number }; onLinked: () => void }): StakeExecutionSeam {
  let planCalls = 0;
  return {
    walletPublicKey: state.walletConnected || link?.linked === true ? WALKTHROUGH_STAKE_WALLET : null,
    reconnect: state.relink && link
      ? async () => {
          await wait(1100);
          link.attempts.current += 1;
          if (state.relink === "declined" && link.attempts.current === 1) return false;
          link.onLinked();
          return true;
        }
      : undefined,
    planFetcher: async (request): Promise<StakeExecutionClientResult> => {
      await wait(900);
      planCalls += 1;
      const answer = state.live?.plan ?? "ok";
      // A scripted refusal the user must fix stays; a scripted outage happens once, so Try Again can be seen working.
      if (answer === "insufficient_sol") return { ok: false, error: answer, availableRaw: "363412345" };
      if (answer !== "ok" && planCalls === 1) return { ok: false, error: answer };
      // The pretend server answers what was ASKED, from the real transactions it has. Anything else it cannot prepare.
      const tx = request.kind === "stake" ? WALKTHROUGH_STAKES.find((t) => t.amountLamports === request.amountLamports) ?? null
        : request.kind === "unstake" ? WALKTHROUGH_UNSTAKES.find((t) => sameSet(t.stakeAccounts.map((a) => a.address), request.stakeAccounts)) ?? null
        : sameSet(W.stakeAccounts.map((a) => a.address), request.stakeAccounts) ? W : null;
      if (tx == null) return { ok: false, error: "unavailable" };
      return { ok: true, plan: walkthroughStakePlan(tx, Date.now()) };
    },
    submit: async (): Promise<SubmitOutcome> => {
      await wait(1400);
      // A state with no script of its own carries on happily: the pretend wallet approves.
      if ((state.live?.wallet ?? "approve") === "approve") return { kind: "submitted", signature: PRETEND_SIGNATURE };
      return state.live?.wallet === "decline" ? { kind: "declined" } : { kind: "failed", detail: "walkthrough" };
    },
    confirmationFetcher: async () => {
      await wait(1200);
      if (state.live?.chain === "never") return { ok: true, state: "pending" };
      return { ok: true, state: state.live?.chain === "failed" ? "failed" : "confirmed" };
    },
  };
}

/** The row's Stake More amount screen a state opens on, holding its text — or null. */
export function stakeRowWalkthroughReview(state: StakeWalkthroughState): StakeReviewModelData | null {
  const want = state.portfolio?.rowReview;
  const row = state.portfolio?.staked.find((p) => p.type === "stake" && p.stake?.voteAccount === NATIVE_STAKE_VOTE_ACCOUNT);
  if (!want || !row || state.portfolio?.walletSolLamports == null) return null;
  const review = buildStakeRowStakeReview({ id: `row-stake:${row.id}`, walletLamports: state.portfolio.walletSolLamports, apyPct: APY_PCT, priceUsd: SOL_PRICE_USD, epochEndsText: "~14 hours" });
  return review.amountEntry ? { ...review, amountEntry: { ...review.amountEntry, initialText: want.text } } : review;
}
