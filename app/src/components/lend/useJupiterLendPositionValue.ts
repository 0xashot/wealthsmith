/**
 * useJupiterLendPositionValue — what the wallet's Jupiter Lend position is worth in USDC right now, for the
 * Withdraw screen's "In Jupiter Lend: …" and Max.
 *
 * The Portfolio row itself shows the receipt balance (jlUSDC): the app has no verified conversion of its own.
 * The exact figure exists on the server, though — a withdrawal of EVERYTHING is simulated before it is offered,
 * and its plan states the USDC that would arrive. So this asks for that plan (through the same client and the
 * same check as the flow) and reads the amount. Nothing is signed or sent; the plan itself is discarded.
 *
 * null while loading, when there is no wallet, or when the server cannot offer it — Withdraw then stays greyed.
 */
import { useContext, useEffect, useState } from "react";
import { fetchLendExecutionPlan } from "../../suggestions/lendExecution/lendExecutionClient";
import { resolveLendPlan } from "../../suggestions/lendExecution/lendFlow";
import { LEND_WITHDRAW_ALL } from "../../suggestions/lendExecution/kaminoLendVerification";
import { LendExecutionSeamContext } from "./lendExecutionSeam";
import { useLendWallet } from "./useLendWallet";

/**
 * @param active     There is a Jupiter Lend row on screen and this is not Demo Mode.
 * @param refreshKey Changes when the position changes (the row's receipt balance) — the value is read again.
 */
export function useJupiterLendPositionValue(active: boolean, refreshKey: string): string | null {
  const seam = useContext(LendExecutionSeamContext);
  const wallet = useLendWallet(seam);
  const walletPublicKey = wallet.sessionPublicKey ?? wallet.publicKey;
  const planFetcher = seam?.planFetcher ?? fetchLendExecutionPlan;
  const [value, setValue] = useState<{ key: string; raw: string } | null>(null);
  const key = `${walletPublicKey ?? ""}:${refreshKey}`;

  useEffect(() => {
    if (!active || walletPublicKey == null) return;
    const controller = new AbortController();
    let cancelled = false;
    const request = { venue: "jupiter_lend" as const, actionId: "position-value", kind: "withdraw" as const, amountRaw: LEND_WITHDRAW_ALL, walletPublicKey };
    void planFetcher(request, { signal: controller.signal }).then((result) => {
      if (cancelled) return;
      const resolved = resolveLendPlan(result, { venue: "jupiter_lend", kind: "withdraw", amountRaw: LEND_WITHDRAW_ALL, walletPublicKey, nowMs: Date.now() });
      if (resolved.ok && /^[1-9][0-9]*$/.test(resolved.plan.terms.amountRaw)) setValue({ key, raw: resolved.plan.terms.amountRaw });
    });
    return () => { cancelled = true; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key]);

  // A value read for another wallet or another balance is not this position's.
  return active && value != null && value.key === key ? value.raw : null;
}
