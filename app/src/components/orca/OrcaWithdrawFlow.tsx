/**
 * OrcaWithdrawFlow — the steps of an Orca withdrawal AFTER the amount is chosen (2026-12-15, orcaExecutionDecision).
 * Shared by the row's Withdraw dialog (OrcaWithdrawModal) and by anything that withdraws everything straight from a
 * card: `flow.start(10_000)` goes directly to the review of Max.
 *
 *   useOrcaWithdrawFlow — the state and the actions: ask our server for the plan and check it here (checkOrcaPlan),
 *                         Approve (the one transaction to the wallet, then the chain), Try Again, back to the amount.
 *                         Reports each step to the host's analytics receiver (orcaEvents) — never an amount or address.
 *   OrcaWithdrawSteps   — what each step shows: the review (each token with its fees, any reward, whether the
 *                         position closes, the network fee), then the ending — completed (with Solscan), declined
 *                         (Close, or back to the review), not sent (Cancel, or Try Again), didn't go through, expired
 *                         (Try Again), or still confirming.
 *
 * Every withdrawal is ONE transaction. The plan lives 25 seconds; Approve on an aged plan asks for a fresh one first
 * and shows it. The wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useContext, useEffect, useRef, useState } from "react";
import InfoPopover from "../InfoPopover";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { lookupMint, type OrcaPositionIdentity, type WalletPosition } from "../../wallet/walletPosition";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import { useOrcaSeam } from "./orcaSeam";
import { SwapFlowEventsContext } from "../swapExecution/swapFlowEvents";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import { ORCA_WSOL_MINT, type OrcaPlan, type OrcaWithdrawRequest } from "../../suggestions/orcaExecution/orcaContracts";
import { checkOrcaPlan, type OrcaClientError } from "../../suggestions/orcaExecution/orcaApi";
import { orcaEventForTransition, type OrcaNotOfferedReason, type OrcaPhaseKind } from "../../suggestions/orcaExecution/orcaEvents";
import {
  HUBBLE_EXPIRED, LEND_CANCEL_LABEL, LEND_NETWORK_FEE_LABEL, LEND_RETRY_LABEL, METEORA_CHAIN_FAILED, METEORA_CONFIRMING, METEORA_DECLINED_TITLE,
  METEORA_DEMO_APPROVE_DISABLED, METEORA_DONE_BODY, METEORA_DONE_LABEL, METEORA_DONE_TITLE, METEORA_POSITION_CLOSES,
  METEORA_POSITION_LABEL, METEORA_POSITION_STAYS, METEORA_PREPARING, METEORA_REVIEW_AGAIN_LABEL, METEORA_REVIEW_TITLE, METEORA_STILL_CONFIRMING,
  METEORA_VIEW_TRANSACTION, ORCA_FEES_INCLUDED_LABEL, ORCA_NO_WALLET, ORCA_OTHER_SOL_LABEL, ORCA_OTHER_SOL_TOOLTIP, ORCA_PLAN_NOTICE, WALLET_DECLINED_DESC, lendFailureCopy, meteoraAwaitingWallet,
  meteoraReceiveLabel, orcaRewardLabel, type OrcaNoticeKey,
} from "../../state/approvedCopy";

export const orcaFmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
export const orcaUsdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rawToNumber = (raw: string, decimals: number) => Number(raw) / 10 ** decimals;
const solscan = (signature: string) => `https://solscan.io/tx/${signature}`;
/** A token's approved icon, or the generic one. */
const tokenIconUrl = (mint: string | undefined): string => {
  const icon = mint ? lookupMint(mint)?.icon : undefined;
  return icon ? resolveTokenIcon(icon).url : fallbackTokenUrl;
};

/** What an action needs from the position's row: its pair, its two tokens (in the pool's order), its identity. */
export type OrcaFlowRow = Pick<WalletPosition, "symbol" | "legs"> & { orcaPosition: OrcaPositionIdentity };

/** A token's name on screen: the row's own word for its two tokens, else the app's, else SOL / a short address. */
export function orcaSymbolOf(row: Pick<WalletPosition, "symbol" | "legs">, mint: string): string {
  const fromRow = row.symbol.split("/")[(row.legs ?? []).findIndex((l) => l.mint === mint)];
  return fromRow ?? (mint === ORCA_WSOL_MINT ? "SOL" : lookupMint(mint)?.symbol ?? `${mint.slice(0, 4)}…`);
}

/** A refusal's words: our own keys kept; a request we got wrong or dropped reads as "unavailable". */
export const orcaNoticeKey = (error: OrcaClientError | "check_failed"): OrcaNoticeKey =>
  error === "rejected_request" || error === "aborted" ? "unavailable" : error === "invalid_answer" ? "check_failed" : error;

export type OrcaFlowPhase =
  | { kind: "amount" }
  | { kind: "preparing" }
  | { kind: "review" }
  | { kind: "refreshing" }
  | { kind: "awaiting" }
  | { kind: "confirming" }
  | { kind: "done" }
  | { kind: "declined" }
  | { kind: "send_failed" }
  | { kind: "chain_failed" }
  | { kind: "expired" }
  | { kind: "pending" };

export type OrcaWithdrawFlow = ReturnType<typeof useOrcaWithdrawFlow>;

export function useOrcaWithdrawFlow(row: OrcaFlowRow, opts: { onProgress?: (progress: SwapProgress) => void; demo?: boolean } = {}) {
  const { onProgress, demo = false } = opts;
  const seam = useOrcaSeam();
  const emit = useContext(SwapFlowEventsContext);
  const cancelled = useRef(false);
  // Reset on mount too: React's development double-mount runs the cleanup once before the real mount.
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  const identity = row.orcaPosition;
  const symbolOf = (mint: string) => orcaSymbolOf(row, mint);

  const [phase, setPhase] = useState<OrcaFlowPhase>({ kind: "amount" });
  const [notice, setNotice] = useState<{ heading: string; body: string } | null>(null);
  const [plan, setPlan] = useState<OrcaPlan | null>(null);
  const [request, setRequest] = useState<OrcaWithdrawRequest | null>(null);
  const [signature, setSignature] = useState<string | null>(null);

  // ANALYTICS — each phase change reports itself (orcaEventForTransition); nothing else is ever sent.
  const previous = useRef<OrcaPhaseKind>("amount");
  const notOffered = useRef<OrcaNotOfferedReason | null>(null);
  const opened = useRef(false);
  const ready = useRef(false);
  const approvedAt = useRef<number | null>(null);
  useEffect(() => {
    const prev = previous.current;
    previous.current = phase.kind;
    const event = orcaEventForTransition(prev, phase.kind, {
      action: "withdraw", notOffered: notOffered.current, sinceApprovalMs: approvedAt.current == null ? null : Date.now() - approvedAt.current,
      alreadyOpened: opened.current, alreadyReady: ready.current,
    });
    if (phase.kind === "preparing") opened.current = true;
    if (phase.kind === "review" && (prev === "preparing" || prev === "refreshing")) ready.current = true;
    notOffered.current = null;
    if (event && emit) emit(event);
  }, [phase.kind, emit]);
  const refuse = (error: OrcaClientError | "check_failed") => {
    notOffered.current = error;
    setPlan(null);
    setNotice(ORCA_PLAN_NOTICE.withdraw[orcaNoticeKey(error)]);
    setPhase({ kind: "amount" });
  };

  /** Ask our server for a plan, and check it here before anything else happens. */
  const preparePlan = async (req: OrcaWithdrawRequest): Promise<OrcaPlan | { error: OrcaClientError | "check_failed" }> => {
    const res = await seam.fetchPlan(req);
    if (!res.ok) return { error: res.error };
    return checkOrcaPlan(res.plan, req, identity) ? res.plan : { error: "check_failed" };
  };

  /** The plan for this share of the position (basis points; 10,000 = all, which closes it), then the review. */
  const start = async (bps: number) => {
    if (seam.walletPublicKey == null) { setNotice(ORCA_NO_WALLET); return; }
    const req: OrcaWithdrawRequest = { actionId: `orca-withdraw:${identity.position}:${bps}`, walletPublicKey: seam.walletPublicKey, position: identity.position, action: "withdraw", bps };
    setNotice(null);
    setPhase({ kind: "preparing" });
    const result = await preparePlan(req);
    if (cancelled.current) return;
    if ("error" in result) { refuse(result.error); return; }
    setRequest(req);
    setPlan(result);
    setPhase({ kind: "review" });
  };

  /** Not sent, or expired: Try Again asks for a fresh plan and shows it. Nothing is sent until Approve again. */
  const retry = async () => {
    if (request == null) { setPhase({ kind: "amount" }); return; }
    setPhase({ kind: "refreshing" });
    const fresh = await preparePlan(request);
    if (cancelled.current) return;
    if ("error" in fresh) { refuse(fresh.error); return; }
    setPlan(fresh);
    setSignature(null);
    setPhase({ kind: "review" });
  };

  const waitForChain = async (sig: string): Promise<"confirmed" | "failed" | "expired" | "pending"> => {
    const startedAt = Date.now();
    while (!cancelled.current && Date.now() - startedAt < CONFIRMATION_DEADLINE_MS) {
      const r = await seam.confirm(sig);
      if (r.ok && r.state === "confirmed") return "confirmed";
      if (r.ok && r.state === "failed") return "failed";
      if (r.ok && r.state === "expired") return "expired";
      await new Promise((res) => setTimeout(res, CONFIRMATION_POLL_INTERVAL_MS));
    }
    return "pending";
  };

  const approve = async () => {
    if (plan == null || request == null || demo) return;
    const current = plan;
    // An aged plan is renewed first, and shown: the user approves what they see.
    if (Date.now() > Date.parse(current.expiresAt)) {
      setPhase({ kind: "refreshing" });
      const fresh = await preparePlan(request);
      if (cancelled.current) return;
      if ("error" in fresh) { refuse(fresh.error); return; }
      setPlan(fresh);
      setPhase({ kind: "review" });
      return;
    }
    approvedAt.current = Date.now();
    setPhase({ kind: "awaiting" });
    const outcome = await seam.send(current.transactions[0]);
    if (cancelled.current) return;
    if (outcome.kind !== "submitted") { setPhase({ kind: outcome.kind === "declined" ? "declined" : "send_failed" }); return; }
    setSignature(outcome.signature);
    onProgress?.("sent");
    setPhase({ kind: "confirming" });
    const landed = await waitForChain(outcome.signature);
    if (cancelled.current) return;
    if (landed === "pending") { setPhase({ kind: "pending" }); return; }
    if (landed === "failed") { setPhase({ kind: "chain_failed" }); return; }
    if (landed === "expired") { setPhase({ kind: "expired" }); return; }
    onProgress?.("landed");
    setPhase({ kind: "done" });
  };

  /** Past the amount: a plan is being reviewed, sent, or has ended. */
  const inStep = phase.kind !== "amount" && phase.kind !== "preparing";
  const busy = phase.kind === "awaiting" || phase.kind === "confirming" || phase.kind === "refreshing";
  const ended = phase.kind === "done" || phase.kind === "chain_failed" || phase.kind === "pending";
  /** Back to where the amount was chosen — offered only while nothing has been sent (or what was sent expired). */
  const back = phase.kind === "review" || phase.kind === "declined" || phase.kind === "send_failed" || phase.kind === "expired"
    ? () => { setPhase({ kind: "amount" }); setPlan(null); setSignature(null); }
    : null;
  /** The step's own title (the review, or how it ended); null while the amount is still being chosen. */
  const stepTitle = !inStep ? null : phase.kind === "done" ? METEORA_DONE_TITLE : phase.kind === "declined" ? METEORA_DECLINED_TITLE
    : phase.kind === "send_failed" ? lendFailureCopy("withdraw", "submit_failed").title : METEORA_REVIEW_TITLE;
  const stepLabel = phase.kind === "awaiting" ? meteoraAwaitingWallet(1, 1) : phase.kind === "confirming" ? METEORA_CONFIRMING : phase.kind === "refreshing" ? METEORA_PREPARING : null;

  // What the plan pays, one card per token: the pool's two tokens (each with its fees — the simulation's figures; a SOL
  // side arrives unwrapped, as SOL), then any reward. The dollar value under it when the server had a price.
  const receiveCards = (p: OrcaPlan): Array<{ key: string; mint: string; label: string; amount: string; usd: string | null }> =>
    p.receive.filter((r) => r.kind === "pool_token" || r.raw !== "0").map((r, i) => {
      const symbol = symbolOf(r.mint);
      const tokens = rawToNumber(r.raw, r.decimals);
      const price = r.priceUsd ?? (r.mint === ORCA_WSOL_MINT ? p.solPriceUsd : null);
      return {
        key: `${i}-${r.mint}`, mint: r.mint, label: r.kind === "reward" ? orcaRewardLabel(symbol) : meteoraReceiveLabel(symbol),
        amount: `${orcaFmt(tokens)} ${symbol}`, usd: price != null ? orcaUsdCents(tokens * price) : null,
      };
    });
  /** The part of what comes back that is unclaimed fees ("0.031 SOL + 7.94 USDC"); null when none, or not known. */
  const feesText = (p: OrcaPlan): string | null => {
    if (p.fees == null) return null;
    const e = p.expectation;
    const parts = [[p.fees.a, e.tokenA] as const, [p.fees.b, e.tokenB] as const]
      .filter(([raw]) => raw !== "0")
      .map(([raw, t]) => `${orcaFmt(rawToNumber(raw, t.decimals))} ${symbolOf(t.mint)}`);
    return parts.length > 0 ? parts.join(" + ") : null;
  };
  /**
   * A closing withdrawal's OTHER SOL: the wallet's SOL change beyond the SOL the pool paid, before the fee. Mostly the
   * position's deposit coming back — but also any wrapped SOL the wallet already held (the plan unwraps it), less the
   * deposit for any token account the plan opens. The parts cannot be told apart here, so it is labelled as what it
   * is (ORCA_OTHER_SOL_LABEL), never as the deposit alone.
   */
  const depositBack = (p: OrcaPlan): string | null => {
    if (!p.closes) return null;
    const solPaid = p.receive.filter((r) => r.mint === ORCA_WSOL_MINT).reduce((sum, r) => sum + BigInt(r.raw), 0n);
    const back = BigInt(p.solDeltaLamports) + BigInt(p.networkFeeLamports) - solPaid;
    return back > 0n ? `${orcaFmt(Number(back) / 1e9)} SOL` : null;
  };

  return {
    phase, setPhase, notice, setNotice, plan, signature, symbolOf,
    start, retry, approve, inStep, busy, ended, back, stepTitle, stepLabel, receiveCards, feesText, depositBack, demo,
  };
}

/** The review and the endings of a withdrawal (flow.inStep). Cancel, Close and Done call onClose. */
export function OrcaWithdrawSteps({ flow, onClose }: { flow: OrcaWithdrawFlow; onClose: () => void }) {
  const { phase, setPhase, plan, signature, busy, stepLabel, receiveCards, feesText, depositBack, demo } = flow;
  // The app's SOL formatter: a fee of 5,000 lamports reads "0.000005 SOL", never "0 SOL".
  const feeText = (p: OrcaPlan) => `${formatSolFromLamports(p.networkFeeLamports) ?? "—"} SOL`;
  const feeUsd = (p: OrcaPlan) => (p.solPriceUsd != null ? formatFeeUsd((Number(p.networkFeeLamports) / 1e9) * p.solPriceUsd) : null);

  if (plan && (phase.kind === "review" || busy)) {
    const fees = feesText(plan);
    const deposit = depositBack(plan);
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={METEORA_REVIEW_TITLE}>
          <dl className="review-modal__metrics swap-confirm__terms">
            {receiveCards(plan).map((c) => (
              <div key={c.key} className="review-modal__metric">
                <dt className="review-modal__metric-label">{c.label}</dt>
                <dd className="review-modal__metric-value">
                  {c.amount}
                  {c.usd && <span className="swap-confirm__value-usd">{c.usd}</span>}
                </dd>
              </div>
            ))}
            {fees && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{ORCA_FEES_INCLUDED_LABEL}</dt>
                <dd className="review-modal__metric-value">{fees}</dd>
              </div>
            )}
            <div className="review-modal__metric">
              <dt className="review-modal__metric-label">{METEORA_POSITION_LABEL}</dt>
              <dd className="review-modal__metric-value">{plan.closes ? METEORA_POSITION_CLOSES : METEORA_POSITION_STAYS}</dd>
            </div>
            {deposit && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{ORCA_OTHER_SOL_LABEL} <InfoPopover label={`${ORCA_OTHER_SOL_LABEL} — more info`} strategy="fixed">{ORCA_OTHER_SOL_TOOLTIP}</InfoPopover></dt>
                <dd className="review-modal__metric-value">{deposit}</dd>
              </div>
            )}
            <div className="review-modal__metric">
              <dt className="review-modal__metric-label">{LEND_NETWORK_FEE_LABEL}</dt>
              <dd className="review-modal__metric-value">
                {feeText(plan)}
                {feeUsd(plan) && <span className="swap-confirm__value-usd">{feeUsd(plan)}</span>}
              </dd>
            </div>
          </dl>
        </section>
        <div className="review-modal__footer review-modal__footer--actions">
          <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={busy}>Cancel</button>
          {busy ? (
            <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
              <span className="cta-hold__label" aria-hidden="true">Approve</span>
              <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
              <span role="status" aria-live="polite" className="sr-only">{stepLabel}</span>
            </button>
          ) : demo ? (
            <span className="swap-confirm__approve-wrap">
              <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>Approve</span></button>
              <span className="swap-confirm__approve-tip" role="tooltip">{METEORA_DEMO_APPROVE_DISABLED}</span>
            </span>
          ) : (
            <button type="button" className="review-modal__primary-action" onClick={() => { void flow.approve(); }}><span>Approve</span></button>
          )}
        </div>
      </>
    );
  }
  if (phase.kind === "declined") {
    // DECLINED IN THE WALLET — as on every other flow: the cross, the shared sentence, Close and back to the review.
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={METEORA_DECLINED_TITLE}>
          <span className="swap-confirm__alert swap-confirm__alert--cross" aria-hidden="true"><ButtonIcon src={xCircleUrl} size={40} /></span>
          <p className="modal__intro">{WALLET_DECLINED_DESC}</p>
        </section>
        <ModalActionsFooter secondaryLabel="Close" onSecondary={onClose}
          primary={{ kind: "button", label: METEORA_REVIEW_AGAIN_LABEL, onClick: () => setPhase(plan ? { kind: "review" } : { kind: "amount" }) }} />
      </>
    );
  }
  if (phase.kind === "send_failed" || phase.kind === "expired") {
    // NOT SENT (the wallet couldn't send it) or EXPIRED (sent, never landed): nothing moved. Try Again prepares a fresh one.
    const title = phase.kind === "send_failed" ? lendFailureCopy("withdraw", "submit_failed").title : METEORA_REVIEW_TITLE;
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={title}>
          <span className={`swap-confirm__alert swap-confirm__alert--${phase.kind === "expired" ? "clock" : "warning"}`} aria-hidden="true">
            <ButtonIcon src={phase.kind === "expired" ? clockUrl : alertCircleUrl} size={40} />
          </span>
          <p className="modal__intro">{phase.kind === "expired" ? HUBBLE_EXPIRED : lendFailureCopy("withdraw", "submit_failed").desc}</p>
          {phase.kind === "expired" && signature && (
            <p className="swap-confirm__transaction"><a href={solscan(signature)} target="_blank" rel="noopener noreferrer">{METEORA_VIEW_TRANSACTION}</a></p>
          )}
        </section>
        <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose}
          primary={{ kind: "button", label: LEND_RETRY_LABEL, onClick: () => { void flow.retry(); } }} />
      </>
    );
  }
  if (phase.kind === "done" && plan) {
    // THE SUCCESS SCREEN, as on the other flows: the mark, "You withdrew", each token on its own line with its icon,
    // a note — and View on Solscan beside Done.
    return (
      <>
        <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={METEORA_DONE_TITLE}>
          <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true"><ButtonIcon src={checkBadgeUrl} size={40} /></span>
          <div className="swap-confirm__settled-block">
            <p className="swap-confirm__settled-label">{METEORA_DONE_LABEL}</p>
            {receiveCards(plan).map((c) => (
              <p key={c.key} className="swap-confirm__settled-amount">
                <img className="swap-confirm__settled-icon" src={tokenIconUrl(c.mint)} alt="" width={24} height={24} />
                <span>{c.amount}</span>
              </p>
            ))}
            <p className="swap-confirm__settled-swapped">{METEORA_DONE_BODY}</p>
          </div>
        </section>
        <ModalActionsFooter
          secondary={signature
            ? { kind: "external-link", label: METEORA_VIEW_TRANSACTION, href: solscan(signature), newTab: true, ariaLabel: `${METEORA_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
            : { kind: "button", label: "Close", onClick: onClose }}
          primary={{ kind: "button", label: "Done", onClick: onClose }}
        />
      </>
    );
  }
  // The other endings: the mark, what happened, the transaction on Solscan, Close.
  const mark = phase.kind === "pending" ? { kind: "clock", glyph: clockUrl } : phase.kind === "chain_failed" ? { kind: "cross", glyph: xCircleUrl } : { kind: "warning", glyph: alertCircleUrl };
  const text = phase.kind === "pending" ? METEORA_STILL_CONFIRMING : phase.kind === "chain_failed" ? METEORA_CHAIN_FAILED : ORCA_PLAN_NOTICE.withdraw.unavailable.body;
  return (
    <>
      <section className="review-modal__section swap-confirm" aria-label={METEORA_REVIEW_TITLE}>
        <span className={`swap-confirm__alert swap-confirm__alert--${mark.kind}`} aria-hidden="true"><ButtonIcon src={mark.glyph} size={40} /></span>
        <p className="modal__intro">{text}</p>
        {signature && (
          <p className="swap-confirm__transaction"><a href={solscan(signature)} target="_blank" rel="noopener noreferrer">{METEORA_VIEW_TRANSACTION}</a></p>
        )}
      </section>
      <div className="review-modal__footer review-modal__footer--actions">
        <button type="button" className="review-modal__tertiary-action" onClick={onClose}>Close</button>
      </div>
    </>
  );
}
