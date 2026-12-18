/**
 * jupStakePlanCheck — BEFORE THE WALLET IS ASKED: a staked-JUP plan against what was asked and what is on screen
 * (2026-12-17).
 *
 * The transaction's bytes cannot confirm every figure the user reads: an unstake carries no amount and no wait, and a
 * withdrawal carries no amount. So besides the rule set (jupStakeVerification, the same the server ran), the plan's
 * figures are compared with the ones shown. THREE answers, because two of them are not the same problem:
 *   ok       ask the wallet.
 *   changed  a sound plan for the same action, but the stake or the wait is not what was shown (a reward claimed on
 *            Jupiter adds to the stake; the program's wait can be changed). Show the plan's figures first — never go
 *            straight to the wallet.
 *   refused  not the plan that was asked for, or it contradicts itself. The wallet is never asked.
 */
import type { JupStakeIdentity } from "../../wallet/walletPosition";
import { JUP_STAKE_ACCOUNT_DEPOSIT_MAX_LAMPORTS, type JupStakePlan, type JupStakeRequest } from "./jupStakeContracts";
import { jupStakeAccounts } from "./jupStakeInstructions";
import { isJupStakeAmountRaw, verifyJupStakePlan } from "./jupStakeVerification";

/** The figures on screen: the row's, or an earlier plan's once its figures have been shown. */
export type JupStakeShown = Pick<JupStakeIdentity, "escrow" | "amountRaw" | "partialRaw" | "maxLock" | "waitSeconds">;
export type JupStakePlanCheck = "ok" | "changed" | "refused";

const isCount = (v: unknown): v is string => typeof v === "string" && /^(0|[1-9][0-9]{0,19})$/.test(v);
const isSeconds = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

/** PURE. See the file comment. */
export function checkJupStakePlan(plan: JupStakePlan, request: JupStakeRequest, shown: JupStakeShown): JupStakePlanCheck {
  const { action } = request;
  // What was asked: this wallet, this action, this amount — on the row of this wallet, in the state the action needs.
  if (plan.actionId !== request.actionId || plan.action !== action || plan.walletPublicKey !== request.walletPublicKey) return "refused";
  if (jupStakeAccounts(request.walletPublicKey)?.escrow !== shown.escrow) return "refused";
  if (shown.maxLock !== (action === "add" || action === "unstake") || shown.amountRaw === "0") return "refused";

  const verdict = verifyJupStakePlan(plan.transactions, request);
  if (!verdict.ok || verdict.networkFeeLamports.toString() !== plan.networkFeeLamports) return "refused";

  // The plan agrees with itself.
  if (!isJupStakeAmountRaw(plan.stakedRaw) || !isCount(plan.partialRaw) || !isSeconds(plan.waitSeconds)) return "refused";
  if (plan.amountRaw !== (action === "add" ? request.amountRaw : plan.stakedRaw)) return "refused";
  if (action === "add" ? plan.unlockAt !== null : !isSeconds(plan.unlockAt)) return "refused";
  if (action === "withdraw" && plan.partialRaw !== "0") return "refused";
  if (!/^-?(0|[1-9][0-9]{0,19})$/.test(plan.solDeltaLamports)) return "refused";
  const solBeyondFee = BigInt(plan.solDeltaLamports) + verdict.networkFeeLamports;
  if (action === "withdraw" ? solBeyondFee < -JUP_STAKE_ACCOUNT_DEPOSIT_MAX_LAMPORTS : solBeyondFee !== 0n) return "refused";

  // …and with the screen. A withdrawal shows no wait: that one has passed.
  if (plan.stakedRaw !== shown.amountRaw || plan.partialRaw !== shown.partialRaw) return "changed";
  return action !== "withdraw" && plan.waitSeconds !== shown.waitSeconds ? "changed" : "ok";
}
