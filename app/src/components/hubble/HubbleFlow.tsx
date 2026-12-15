/**
 * HubbleFlow — the steps of a Hubble Repay, Withdraw or Close AFTER the first screen (2026-12-15, hubbleDecision
 * AMENDED 2026-12-15). Shared by the row's dialog (HubbleActionModal) and, for "close", by the Hubble exit card.
 *
 *   useHubbleFlow — the state and the actions: ask our server for the plan and check it here (checkHubblePlan),
 *                   Approve (the one transaction to the wallet, then the chain), Try Again, back to the first screen.
 *                   Reports each step to the host's analytics receiver (hubbleEvents) — never an amount or address.
 *   HubbleSteps   — what each step shows: the review, then the ending — completed (with Solscan), declined (Close, or
 *                   back to the review), not sent (Cancel, or Try Again), didn't go through, expired (Try Again), or
 *                   still confirming.
 *
 * Every action is ONE transaction. The plan lives 25 seconds; Approve on an aged plan asks for a fresh one first and
 * shows it. The wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useContext, useEffect, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { lookupMint, type HubbleLoanIdentity, type WalletPosition } from "../../wallet/walletPosition";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import { useHubbleSeam } from "./hubbleSeam";
import { SwapFlowEventsContext } from "../swapExecution/swapFlowEvents";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import { USDH_MINT, WSOL_MINT, type HubbleAction, type HubblePlan, type HubbleRequest } from "../../suggestions/hubbleExecution/hubbleContracts";
import { checkHubblePlan, hubbleSymbolOf, type HubbleClientError } from "../../suggestions/hubbleExecution/hubbleApi";
import { hubbleEventForTransition, type HubbleNotOfferedReason, type HubblePhaseKind } from "../../suggestions/hubbleExecution/hubbleEvents";
import {
  HUBBLE_AWAITING_WALLET, HUBBLE_CHAIN_FAILED, HUBBLE_CONFIRMING, HUBBLE_CONVERSION_FEE_LABEL, HUBBLE_DEBT_AFTER_LABEL, HUBBLE_DEBT_PAID_OFF,
  HUBBLE_DECLINED_TITLE, HUBBLE_DEMO_APPROVE_DISABLED, HUBBLE_DONE_BODY, HUBBLE_DONE_LABEL, HUBBLE_DONE_TITLE, HUBBLE_EXPIRED,
  HUBBLE_FROM_USDC_LABEL, HUBBLE_FROM_USDH_LABEL, HUBBLE_NO_WALLET, HUBBLE_NOT_SENT_DESC, HUBBLE_NOT_SENT_TITLE, HUBBLE_PLAN_NOTICE,
  HUBBLE_PREPARING, HUBBLE_REPAY_AMOUNT_LABEL, HUBBLE_REVIEW_TITLE, HUBBLE_STILL_CONFIRMING, HUBBLE_VIEW_TRANSACTION,
  HUBBLE_LEFTOVER_LABEL, LEND_CANCEL_LABEL, LEND_NETWORK_FEE_LABEL, LEND_RETRY_LABEL, WALLET_DECLINED_DESC, hubbleGetBackLabel, hubbleLeftoverText,
  type HubbleNoticeKey,
} from "../../state/approvedCopy";

const solscan = (signature: string) => `https://solscan.io/tx/${signature}`;
const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tokens = (raw: string | bigint, decimals: number) => Number(BigInt(raw)) / 10 ** decimals;
const fmtTokens = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 6 });
/** A stable amount (6 decimals), exact: "190.5" → "190.50", "0.123456" stays. */
export const fmtStable = (raw: string | bigint) => tokens(raw, 6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const tokenIconUrl = (mint: string | undefined): string => {
  const icon = mint ? lookupMint(mint)?.icon : undefined;
  return icon ? resolveTokenIcon(icon).url : fallbackTokenUrl;
};

/** What an action needs from the loan's row: its name and its loan (hubbleLoan). */
export type HubbleFlowRow = Pick<WalletPosition, "symbol"> & { hubbleLoan: HubbleLoanIdentity };

type HubblePhase =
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

export type HubbleFlow = ReturnType<typeof useHubbleFlow>;


const noticeKey = (error: HubbleClientError | "check_failed"): HubbleNoticeKey =>
  error === "rejected_request" || error === "invalid_plan" || error === "aborted" ? (error === "invalid_plan" ? "check_failed" : "unavailable") : error;

export function useHubbleFlow(row: HubbleFlowRow, action: HubbleAction, opts: { onProgress?: (progress: SwapProgress) => void; demo?: boolean } = {}) {
  const { onProgress, demo = false } = opts;
  const seam = useHubbleSeam();
  const emit = useContext(SwapFlowEventsContext);
  const cancelled = useRef(false);
  // Reset on mount too: React's development double-mount runs the cleanup once before the real mount.
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  const loan = row.hubbleLoan;

  const [phase, setPhaseState] = useState<HubblePhase>({ kind: "amount" });
  const [notice, setNotice] = useState<{ heading: string; body: string } | null>(null);
  const [plan, setPlan] = useState<HubblePlan | null>(null);
  const [request, setRequest] = useState<HubbleRequest | null>(null);
  const [signature, setSignature] = useState<string | null>(null);

  // ANALYTICS — each phase change reports itself (hubbleEventForTransition); nothing else is ever sent.
  const previous = useRef<HubblePhaseKind>("amount");
  const notOffered = useRef<HubbleNotOfferedReason | null>(null);
  const opened = useRef(false);
  const ready = useRef(false);
  const approvedAt = useRef<number | null>(null);
  useEffect(() => {
    const prev = previous.current;
    previous.current = phase.kind;
    const event = hubbleEventForTransition(prev, phase.kind, {
      action, notOffered: notOffered.current, sinceApprovalMs: approvedAt.current == null ? null : Date.now() - approvedAt.current,
      alreadyOpened: opened.current, alreadyReady: ready.current,
    });
    if (phase.kind === "preparing") opened.current = true;
    if (phase.kind === "review" && (prev === "preparing" || prev === "refreshing")) ready.current = true;
    notOffered.current = null;
    if (event && emit) emit(event);
  }, [phase.kind, action, emit]);
  const setPhase = (p: HubblePhase) => setPhaseState(p);
  const refuse = (error: HubbleClientError | "check_failed") => {
    notOffered.current = error;
    setPlan(null);
    setNotice(HUBBLE_PLAN_NOTICE[noticeKey(error)]);
    setPhase({ kind: "amount" });
  };

  /** Ask our server for a plan, and check it here before anything else happens. */
  const preparePlan = async (req: HubbleRequest): Promise<HubblePlan | { error: HubbleClientError | "check_failed" }> => {
    const res = await seam.fetchPlan(req);
    if (!res.ok) return { error: res.error };
    return checkHubblePlan(res.plan, req, loan) ? res.plan : { error: "check_failed" };
  };

  /** The plan (for a repay: of this many USDH base units), then the review. A refusal comes back as the notice. */
  const start = async (amountRaw?: bigint) => {
    if (seam.walletPublicKey == null) { setNotice(HUBBLE_NO_WALLET); return; }
    const req: HubbleRequest = {
      actionId: `hubble-${action}:${loan.metadata}:${action === "repay" ? String(amountRaw ?? 0n) : "all"}`,
      walletPublicKey: seam.walletPublicKey, metadata: loan.metadata, action,
      ...(action === "repay" ? { amountRaw: String(amountRaw ?? 0n) } : {}),
    };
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

  /** Past the first screen: a plan is being reviewed, sent, or has ended. */
  const inStep = phase.kind !== "amount" && phase.kind !== "preparing";
  const busy = phase.kind === "awaiting" || phase.kind === "confirming" || phase.kind === "refreshing";
  const ended = phase.kind === "done" || phase.kind === "chain_failed" || phase.kind === "pending";
  /** Back to the first screen — offered only while nothing has been sent. */
  const back = phase.kind === "review" || phase.kind === "declined" || phase.kind === "send_failed" || phase.kind === "expired"
    ? () => { setPhase({ kind: "amount" }); setPlan(null); setSignature(null); }
    : null;
  const stepTitle = !inStep ? null : phase.kind === "done" ? HUBBLE_DONE_TITLE[action] : phase.kind === "declined" ? HUBBLE_DECLINED_TITLE[action]
    : phase.kind === "send_failed" ? HUBBLE_NOT_SENT_TITLE[action] : HUBBLE_REVIEW_TITLE[action];
  const stepLabel = phase.kind === "awaiting" ? HUBBLE_AWAITING_WALLET : phase.kind === "confirming" ? HUBBLE_CONFIRMING : phase.kind === "refreshing" ? HUBBLE_PREPARING : null;

  /** What the plan gives back, one card per token: the amount, and its dollar value when the server had a price. */
  const receiveCards = (p: HubblePlan): Array<{ key: string; mint: string; label: string; amount: string; usd: string | null }> =>
    p.receive.map((r) => {
      const symbol = hubbleSymbolOf(loan, r.index, r.mint);
      const n = tokens(r.raw, r.decimals);
      const price = r.priceUsd ?? (r.mint === WSOL_MINT ? p.solPriceUsd : null);
      return { key: `${r.index}`, mint: r.mint, label: hubbleGetBackLabel(symbol), amount: `${fmtTokens(n)} ${symbol}`, usd: price != null ? usdCents(n * price) : null };
    });

  return {
    action, phase, setPhase, notice, setNotice, plan, signature, loan,
    start, retry, approve, inStep, busy, ended, back, stepTitle, stepLabel, receiveCards, demo,
  };
}

/** The review and the endings (flow.inStep). Cancel, Close and Done call onClose. */
export function HubbleSteps({ flow, onClose }: { flow: HubbleFlow; onClose: () => void }) {
  const { action, phase, setPhase, plan, signature, busy, stepLabel, receiveCards, demo } = flow;
  const feeText = (p: HubblePlan) => `${formatSolFromLamports(p.networkFeeLamports) ?? "—"} SOL`;
  const feeUsd = (p: HubblePlan) => (p.solPriceUsd != null ? formatFeeUsd((Number(p.networkFeeLamports) / 1e9) * p.solPriceUsd) : null);
  // The program repays at most the debt: what is actually repaid is the smaller of the two.
  const repaid = (p: HubblePlan): bigint | null => {
    if (p.repay == null) return null;
    const a = BigInt(p.repay.amountRaw), d = BigInt(p.repay.debtRaw);
    return a < d ? a : d;
  };

  if (plan && (phase.kind === "review" || busy)) {
    const r = plan.repay;
    const paid = repaid(plan);
    // USDC converted to cover the small buffer above the debt: what isn't burned stays in the wallet as USDH (at most
    // the buffer; less as interest is added before it lands).
    const leftover = r && BigInt(r.usdcSpentRaw) > 0n && BigInt(r.amountRaw) > BigInt(r.debtRaw) ? BigInt(r.amountRaw) - BigInt(r.debtRaw) : null;
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={HUBBLE_REVIEW_TITLE[action]}>
          <dl className="review-modal__metrics swap-confirm__terms">
            {r && paid != null && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{HUBBLE_REPAY_AMOUNT_LABEL}</dt>
                <dd className="review-modal__metric-value">{fmtStable(paid)} USDH</dd>
              </div>
            )}
            {r && BigInt(r.usdhSpentRaw) > 0n && BigInt(r.usdcSpentRaw) > 0n && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{HUBBLE_FROM_USDH_LABEL}</dt>
                <dd className="review-modal__metric-value">{fmtStable(r.usdhSpentRaw)} USDH</dd>
              </div>
            )}
            {r && BigInt(r.usdcSpentRaw) > 0n && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{HUBBLE_FROM_USDC_LABEL}</dt>
                <dd className="review-modal__metric-value">{fmtStable(r.usdcSpentRaw)} USDC</dd>
              </div>
            )}
            {r && BigInt(r.psmFeeRaw) > 0n && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{HUBBLE_CONVERSION_FEE_LABEL}</dt>
                <dd className="review-modal__metric-value">{fmtStable(r.psmFeeRaw)} USDC</dd>
              </div>
            )}
            {r && r.debtAfterRaw != null && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{HUBBLE_DEBT_AFTER_LABEL}</dt>
                <dd className="review-modal__metric-value">{BigInt(r.debtAfterRaw) === 0n ? HUBBLE_DEBT_PAID_OFF : `${fmtStable(r.debtAfterRaw)} USDH`}</dd>
              </div>
            )}
            {leftover != null && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{HUBBLE_LEFTOVER_LABEL}</dt>
                <dd className="review-modal__metric-value">{hubbleLeftoverText(fmtStable(leftover))}</dd>
              </div>
            )}
            {receiveCards(plan).map((c) => (
              <div key={c.key} className="review-modal__metric">
                <dt className="review-modal__metric-label">{c.label}</dt>
                <dd className="review-modal__metric-value">
                  {c.amount}
                  {c.usd && <span className="swap-confirm__value-usd">{c.usd}</span>}
                </dd>
              </div>
            ))}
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
              <span className="swap-confirm__approve-tip" role="tooltip">{HUBBLE_DEMO_APPROVE_DISABLED}</span>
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
        <section className="review-modal__section swap-confirm" aria-label={HUBBLE_DECLINED_TITLE[action]}>
          <span className="swap-confirm__alert swap-confirm__alert--cross" aria-hidden="true"><ButtonIcon src={xCircleUrl} size={40} /></span>
          <p className="modal__intro">{WALLET_DECLINED_DESC}</p>
        </section>
        <ModalActionsFooter secondaryLabel="Close" onSecondary={onClose}
          primary={{ kind: "button", label: HUBBLE_REVIEW_TITLE[action], onClick: () => setPhase(plan ? { kind: "review" } : { kind: "amount" }) }} />
      </>
    );
  }
  if (phase.kind === "send_failed" || phase.kind === "expired") {
    // NOT SENT (the wallet couldn't send it) or EXPIRED (sent, never landed): nothing moved. Try Again prepares a fresh one.
    const title = phase.kind === "send_failed" ? HUBBLE_NOT_SENT_TITLE[action] : HUBBLE_REVIEW_TITLE[action];
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={title}>
          <span className={`swap-confirm__alert swap-confirm__alert--${phase.kind === "expired" ? "clock" : "warning"}`} aria-hidden="true">
            <ButtonIcon src={phase.kind === "expired" ? clockUrl : alertCircleUrl} size={40} />
          </span>
          <p className="modal__intro">{phase.kind === "expired" ? HUBBLE_EXPIRED : HUBBLE_NOT_SENT_DESC}</p>
          {phase.kind === "expired" && signature && (
            <p className="swap-confirm__transaction"><a href={solscan(signature)} target="_blank" rel="noopener noreferrer">{HUBBLE_VIEW_TRANSACTION}</a></p>
          )}
        </section>
        <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose}
          primary={{ kind: "button", label: LEND_RETRY_LABEL, onClick: () => { void flow.retry(); } }} />
      </>
    );
  }
  if (phase.kind === "done" && plan) {
    // THE SUCCESS SCREEN, as on the other flows: the mark, what happened, each token on its own line, View on Solscan + Done.
    const paid = repaid(plan);
    const lines = action === "repay" && paid != null
      ? [{ key: "usdh", mint: USDH_MINT, amount: `${fmtStable(paid)} USDH` }]
      : receiveCards(plan).map((c) => ({ key: c.key, mint: c.mint, amount: c.amount }));
    return (
      <>
        <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={HUBBLE_DONE_TITLE[action]}>
          <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true"><ButtonIcon src={checkBadgeUrl} size={40} /></span>
          <div className="swap-confirm__settled-block">
            <p className="swap-confirm__settled-label">{HUBBLE_DONE_LABEL[action]}</p>
            {lines.map((l) => (
              <p key={l.key} className="swap-confirm__settled-amount">
                <img className="swap-confirm__settled-icon" src={tokenIconUrl(l.mint)} alt="" width={24} height={24} />
                <span>{l.amount}</span>
              </p>
            ))}
            <p className="swap-confirm__settled-swapped">{HUBBLE_DONE_BODY[action]}</p>
          </div>
        </section>
        <ModalActionsFooter
          secondary={signature
            ? { kind: "external-link", label: HUBBLE_VIEW_TRANSACTION, href: solscan(signature), newTab: true, ariaLabel: `${HUBBLE_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
            : { kind: "button", label: "Close", onClick: onClose }}
          primary={{ kind: "button", label: "Done", onClick: onClose }}
        />
      </>
    );
  }
  // The other endings: the mark, what happened, the transaction on Solscan, Close.
  const mark = phase.kind === "pending" ? { kind: "clock", glyph: clockUrl } : phase.kind === "chain_failed" ? { kind: "cross", glyph: xCircleUrl } : { kind: "warning", glyph: alertCircleUrl };
  const text = phase.kind === "pending" ? HUBBLE_STILL_CONFIRMING : phase.kind === "chain_failed" ? HUBBLE_CHAIN_FAILED : HUBBLE_PLAN_NOTICE.unavailable.body;
  return (
    <>
      <section className="review-modal__section swap-confirm" aria-label={HUBBLE_REVIEW_TITLE[action]}>
        <span className={`swap-confirm__alert swap-confirm__alert--${mark.kind}`} aria-hidden="true"><ButtonIcon src={mark.glyph} size={40} /></span>
        <p className="modal__intro">{text}</p>
        {signature && (
          <p className="swap-confirm__transaction"><a href={solscan(signature)} target="_blank" rel="noopener noreferrer">{HUBBLE_VIEW_TRANSACTION}</a></p>
        )}
      </section>
      <div className="review-modal__footer review-modal__footer--actions">
        <button type="button" className="review-modal__tertiary-action" onClick={onClose}>Close</button>
      </div>
    </>
  );
}
