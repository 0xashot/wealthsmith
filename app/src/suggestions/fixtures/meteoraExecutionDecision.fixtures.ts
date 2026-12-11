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
  return checks;
}
