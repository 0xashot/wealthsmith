/**
 * meteoraExecutionDecision.fixtures — the Meteora plan's decisions as recorded (2026-12-11).
 *   MXD-1 what is allowed: DLMM and DAMM v2 add + remove; DAMM v1 remove only; add only to a held position
 *   MXD-2 the row figure is fees earned, not an APY (an amendment); the exit card from $50; the programs match the
 *         ones the app already reads and the vetting record
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FixtureCheck } from "./fixtureCheck";
import { METEORA_EXECUTION_DECISION, meteoraActionAllowed } from "../meteoraExecutionDecision";
import { METEORA_ASSESSMENT_BINDING } from "../meteoraRubricV1AutomatedAssessment";
import { CP_AMM_PROGRAM_ID } from "@meteora-ag/cp-amm-sdk";
import { feeLegs, priceFeesEarned } from "../../wallet/lpFeesEarned";
import { formatAmount, formatAmountWhole } from "../../components/deployTable";
import type { WalletPosition } from "../../wallet/walletPosition";

export function runMeteoraExecutionDecisionFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const d = METEORA_EXECUTION_DECISION;

  add("MXD-1: recorded as the product owner's decision of 2026-12-11, in his words",
    d.decidedByRole === "ws_product_owner" && d.decidedAt === "2026-12-11" && d.ownerWords === "agree with recommendations", d.ownerWords);
  add("MXD-1: DLMM and DAMM v2 — add and remove; DAMM v1 — remove only",
    meteoraActionAllowed("dlmm", "add") && meteoraActionAllowed("dlmm", "remove") && meteoraActionAllowed("damm_v2", "add") && meteoraActionAllowed("damm_v2", "remove")
      && meteoraActionAllowed("damm_v1", "remove") && !meteoraActionAllowed("damm_v1", "add"), JSON.stringify(d.actions));
  add("MXD-1: add only to a position already held (no new positions, no range choice)", d.addToExistingPositionOnly === true, "existing only");

  add("MXD-2: the row shows fees earned (unclaimed), not an APY — recorded as an amendment of the live-position APY rule",
    d.rowFigure === "fees_earned_unclaimed" && d.amendsLivePositionApyRule === true, d.rowFigure);
  add("MXD-2: an exit card from $50 held, ending in remove-all", d.exitCard.enabled && d.exitCard.minUsd === 50 && d.exitCard.endsIn === "remove_all", JSON.stringify(d.exitCard));
  const root = join(process.cwd(), "src");
  const dammReader = readFileSync(join(root, "wallet/meteoraDamm.ts"), "utf8");
  add("MXD-2: the programs are the vetted DLMM program and the DAMM v1 program the app already reads",
    d.programs.dlmm === METEORA_ASSESSMENT_BINDING.dlmmProgram && dammReader.includes(`"${d.programs.damm_v1}"`), JSON.stringify(d.programs));

  /* MXD-3 — DAMM v2 detection (2026-12-11): read for every connected wallet, beside DLMM. */
  const reader = readFileSync(join(root, "wallet/meteoraDammV2.ts"), "utf8");
  const portfolio = readFileSync(join(root, "wallet/useWalletPortfolio.ts"), "utf8");
  add("MXD-3: the DAMM v2 reader uses Meteora's SDK for the program the decision names",
    CP_AMM_PROGRAM_ID.toBase58() === d.programs.damm_v2 && reader.includes("amm.getPositionsByUser(") && reader.includes("getAmountAFromLiquidityDelta(") && reader.includes("positionLiquidity("), CP_AMM_PROGRAM_ID.toBase58());
  add("MXD-3: one row per position, keyed by its NFT, valued later from its two legs, and no APY (fees earned is a later step)",
    reader.includes("mint: nftMint") && reader.includes('id: `meteora-damm-v2-${o.position.toBase58()}`') && reader.includes("legs: [") && reader.includes("apy: null"), "row");
  add("MXD-3: the portfolio read runs it for every connected wallet, its failure is reported, and its rows join the LP rows",
    portfolio.includes('withTimeout(loadMeteoraDammV2(connection, owner.toBase58()), PROTOCOL_TIMEOUT_MS, "meteora_damm_v2")')
      && portfolio.includes('| "meteora_damm_v2"') && portfolio.includes('...(meteoraDammV2Res.status === "fulfilled" ? meteoraDammV2Res.value : []),'), "wired");

  /* MXD-4 — Fees earned on Meteora rows (2026-12-11), in place of an APY. */
  const SOL = "So11111111111111111111111111111111111111112", USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const fees = feeLegs({ mint: SOL, raw: 31_000_000, decimals: 9 }, { mint: USDC, raw: 7_940_000, decimals: 6 });
  const row = { id: "r", type: "protocol", amount: "4.2 SOL + 610 USDC", symbol: "SOL/USDC", feesEarned: fees } as unknown as WalletPosition;
  const priced = priceFeesEarned(row, new Map([[SOL, { priceUsd: 150 }], [USDC, { priceUsd: 1 }]]));
  const unpriced = priceFeesEarned(row, new Map([[SOL, { priceUsd: 150 }]]));
  const onlyPricedSide = priceFeesEarned({ ...row, feesEarned: feeLegs({ mint: SOL, raw: 0, decimals: 9 }, { mint: USDC, raw: 7_940_000, decimals: 6 }) } as WalletPosition, new Map([[USDC, { priceUsd: 1 }]]));
  add("MXD-4: fees earned are priced from the same sourced prices — any unpriced fee token → no value (never a partial sum); a zero side needs no price",
    Math.abs((priced.feesEarned?.valueUsd ?? 0) - 12.59) < 1e-9 && unpriced.feesEarned?.valueUsd === null && onlyPricedSide.feesEarned?.valueUsd === 7.94
      && priceFeesEarned({ ...row, feesEarned: undefined } as WalletPosition, new Map()) .feesEarned === undefined, String(priced.feesEarned?.valueUsd));
  const dlmm = readFileSync(join(root, "wallet/meteoraDlmm.ts"), "utf8");
  const card = readFileSync(join(root, "components/EarningAssetsCard.tsx"), "utf8");
  add("MXD-4: read on chain — DLMM each position's feeX / feeY, DAMM v2 the SDK's unclaimed LP fee; priced after the legs in the portfolio read",
    dlmm.includes("pos.positionData.feeX") && dlmm.includes("feesEarned: feeLegs(") && reader.includes("getUnClaimLpFee(pool, o.positionState)") && reader.includes("feesEarned: feeLegs(")
      && portfolio.includes("priceFeesEarned(applyPrice(p, prices, confirmedNoPrice), prices)"), "readers");
  add("MXD-4: the APY cell shows the unclaimed fees with an info icon (hover: \"Unclaimed fees\", no label under it) for a row that has them, and the APY otherwise",
    card.includes("{p.feesEarned ? (") && card.includes("<InfoPopover label={LP_UNCLAIMED_FEES_ARIA} strategy=\"fixed\" size=\"sm\">{LP_UNCLAIMED_FEES_INFO}</InfoPopover>") && !card.includes("LP_FEES_EARNED_LABEL") && card.includes("formatApy(p.apy)")
      // …only beside an amount (no icon beside "—").
      && card.includes("p.feesEarned.valueUsd != null ? (")
      && readFileSync(join(root, "state/approvedCopy.ts"), "utf8").includes('export const LP_UNCLAIMED_FEES_INFO = "Unclaimed fees";'), "cell");
  add("MXD-4: an amount that is already a phrase (an LP pair, a loan) is shown as it is — not followed by the pair again",
    formatAmount(row) === "4.2 SOL + 610 USDC" && formatAmountWhole(row) === "4.2 SOL + 610 USDC"
      && formatAmount({ uiAmount: 4200, symbol: "USDC", type: "token" } as unknown as WalletPosition).startsWith("4,200 "), formatAmount(row));
  add("MXD-4: a two-token pool row shows both tokens' icons, overlapping (not a lending row with a debt leg)",
    card.includes("function lpPairIconUrls(") && card.includes('legs.some((l) => l.side !== "long")') && readFileSync(join(root, "components/AssetIdentity.tsx"), "utf8").includes("asset-identity__pair"), "pair icon");
  return checks;
}
