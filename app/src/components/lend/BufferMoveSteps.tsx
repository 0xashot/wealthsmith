/**
 * BufferMoveSteps — the Safety Buffer move's two steps (product decision 2026-12-16), under one review, two wallet
 * approvals. It is the ONLY owner of the chain:
 *
 *   step 1 — withdraw EVERYTHING from the unvetted Kamino vault (Kamino Vault lane, amount "all").
 *            When it has LANDED, its completed screen offers "Continue to Step 2".
 *   step 2 — mounted only after step 1 landed AND that button was pressed: deposit into Kamino SOL/BTC lending the
 *            buffer gap measured when the card was built, capped at what step 1 actually returned (bufferMoveDepositRaw).
 *            The rest stays in the wallet. Any ending that did not deposit says where the USDC is — except "may still
 *            complete" (confirm_timeout), where the deposit may have landed; the sheet leaves the line out there.
 *   Leaving step 2 before anything was sent (Cancel, ×) just closes the review (owner, 2026-12-17: no "skipped"
 *   ending); its back control is shown DISABLED — the vault is empty, there is no step 1 to go back to.
 *
 * Both steps are the ordinary LendFlowSection — the same plan check, the same Approve, the same endings. Nothing here
 * builds, alters or signs a transaction. No Buffer is used here (BRN-13).
 */
import { useState } from "react";
import LendFlowSection, { type LendFlowPreset, type LendProgress, type LendStepHeader } from "./LendFlowSection";
import { formatUsdcTokens } from "./LendConfirmSheet";
import { LendVaultContext, LendVenueContext } from "./lendVenueContext";
import { lendSettledDisplayRaw } from "../../suggestions/lendExecution/lendFlow";
import { bufferMoveDepositRaw } from "../../suggestions/lendExecution/bufferMove";
import type { KaminoVaultRef } from "../../suggestions/lendExecution/lendReviewModels";
import {
  BUFFER_MOVE_STEP2_CTA, BUFFER_MOVE_STEP2_ENDING_NOTE, bufferMoveStep2Note, bufferMoveStepPrefix,
} from "../../state/approvedCopy";

export type BufferMoveStage = "step1" | "step2";

/** REVIEW SURFACES ONLY: open at a stage, each step frozen at a state, with what step 1 returned. */
export interface BufferMovePreset {
  stage: BufferMoveStage;
  step1?: LendFlowPreset;
  step2?: LendFlowPreset;
  /** What step 1 returned (raw USDC). With stage "step1" and a confirmed preset, the follow-up is offered from it. */
  arrivedRaw?: string | null;
}

interface Props {
  actionId: string;
  vault: KaminoVaultRef;
  /** The vault position's value as last read, shown until step 1's plan states the exact figure. */
  approxAllRaw: string;
  thenDeposit: { gapRaw: string; apyText: string | null };
  /** Back to the review (only from step 1, before anything was sent). */
  onBackToReview: () => void;
  onClose: () => void;
  onProgress?: (progress: LendProgress) => void;
  onHeader: (header: LendStepHeader) => void;
  demo?: boolean;
  preset?: BufferMovePreset;
}

const usdc = (raw: string): string => `${formatUsdcTokens(raw)} USDC`;

export default function BufferMoveSteps({ actionId, vault, approxAllRaw, thenDeposit, onBackToReview, onClose, onProgress, onHeader, demo = false, preset }: Props) {
  const [stage, setStage] = useState<BufferMoveStage>(preset?.stage ?? "step1");
  /** What step 1 returned to the wallet — the plan the app checked and the chain confirmed. */
  const [arrivedRaw, setArrivedRaw] = useState<string | null>(preset?.arrivedRaw ?? null);
  const depositRaw = arrivedRaw != null ? bufferMoveDepositRaw({ gapRaw: thenDeposit.gapRaw, arrivedRaw }) : null;
  const staysRaw = depositRaw != null && arrivedRaw != null ? BigInt(arrivedRaw) - BigInt(depositRaw) : 0n;
  const staysText = staysRaw >= 10_000n ? usdc(((staysRaw / 10_000n) * 10_000n).toString()) : null;
  // Each step's header, under "Step n of 2 · ". Step 2's back control is never usable — there is no step 1 to return to
  // (the vault is empty now) — so where the flow would offer it, it is shown disabled (AMENDED 2026-12-17, owner: it led
  // to a "skipped" ending).
  const header = (step: 1 | 2) => (h: LendStepHeader) =>
    onHeader({ ...h, title: `${bufferMoveStepPrefix(step)}${h.title}`, ...(step === 2 && h.back === "available" ? { back: "disabled" as const } : {}) });

  if (stage === "step2" && depositRaw != null) {
    return (
      <LendVenueContext.Provider value="kamino">
        <LendVaultContext.Provider value={null}>
          <LendFlowSection
            key="buffer-move-step2"
            kind="deposit"
            actionId={`${actionId}:deposit`}
            amountRaw={depositRaw}
            apyText={thenDeposit.apyText}
            // Cancel before anything is sent just closes the review (owner, 2026-12-17) — never back to step 1.
            onBack={onClose}
            onClose={onClose}
            onProgress={onProgress}
            onHeader={header(2)}
            preset={preset?.stage === "step2" ? preset.step2 : undefined}
            demo={demo}
            endingNote={BUFFER_MOVE_STEP2_ENDING_NOTE}
            retryShortfallOnceAfterMs={2000}
          />
        </LendVaultContext.Provider>
      </LendVenueContext.Provider>
    );
  }

  return (
    <LendVenueContext.Provider value="kamino_vault">
      <LendVaultContext.Provider value={vault}>
        <LendFlowSection
          key="buffer-move-step1"
          kind="withdraw"
          actionId={`${actionId}:withdraw`}
          amountRaw="all"
          approxAllRaw={approxAllRaw}
          onBack={onBackToReview}
          onClose={onClose}
          // Step 1 landing is reported as "landed": the vault is empty, so reopening the card would ask for a withdrawal
          // the server refuses. Closing re-reads the wallet; the rail then builds whatever is true.
          onProgress={onProgress}
          onHeader={header(1)}
          preset={preset?.stage === "step1" || preset?.stage === "step2" ? preset.step1 : undefined}
          demo={demo}
          onSettled={(r) => { if (r.phase === "confirmed" && r.plan) setArrivedRaw(lendSettledDisplayRaw(r.plan)); }}
          followUp={depositRaw != null
            ? { label: BUFFER_MOVE_STEP2_CTA, note: bufferMoveStep2Note(usdc(depositRaw), staysText), onClick: () => setStage("step2") }
            : undefined}
        />
      </LendVaultContext.Provider>
    </LendVenueContext.Provider>
  );
}
