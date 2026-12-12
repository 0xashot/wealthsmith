/**
 * MeteoraWithdrawFlow — the steps of a Meteora withdrawal AFTER the amount is chosen, shared by the row's Withdraw dialog
 * (MeteoraWithdrawModal) and the Meteora exit card's review (MeteoraExitFooter, 2026-12-12).
 *
 *   useMeteoraWithdrawFlow — the state and the actions: ask our server for the plan and check it here
 *                            (checkMeteoraRemovePlan), Approve (each transaction to the wallet in turn, then the chain),
 *                            Try Again, back to where the amount was chosen.
 *   MeteoraWithdrawSteps   — what each step shows: the review, then the ending — completed (with Solscan), declined
 *                            (Close, or back to the review), not sent (Cancel, or Try Again), didn't go through, partly
 *                            done, or still confirming.
 *
 * The plan lives 25 seconds; Approve on an aged plan asks for a fresh one first and shows it. The wallet signs and
 * sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useEffect, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { lookupMint, type WalletPosition } from "../../wallet/walletPosition";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import { useMeteoraWithdrawSeam } from "./meteoraWithdrawSeam";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import type { MeteoraRemovePlan, MeteoraRemoveRequest } from "../../suggestions/meteoraExecution/meteoraRemoveContracts";
import { checkMeteoraRemovePlan, type MeteoraRemoveClientError } from "../../suggestions/meteoraExecution/meteoraRemoveApi";
import {
  METEORA_CHAIN_FAILED, METEORA_CONFIRMING, METEORA_DECLINED_TITLE, METEORA_DEMO_APPROVE_DISABLED, METEORA_REVIEW_AGAIN_LABEL, WALLET_DECLINED_DESC,
  METEORA_DEPOSIT_BACK_LABEL, METEORA_DONE_BODY, METEORA_DONE_LABEL, METEORA_DONE_TITLE, METEORA_NO_WALLET,
  METEORA_PLAN_NOTICE, METEORA_POSITION_CLOSES, METEORA_POSITION_LABEL, METEORA_POSITION_STAYS, METEORA_PREPARING,
  METEORA_REVIEW_TITLE, METEORA_STILL_CONFIRMING, LEND_CANCEL_LABEL, LEND_RETRY_LABEL, lendFailureCopy, METEORA_VIEW_TRANSACTION,
  LEND_NETWORK_FEE_LABEL, meteoraReceiveLabel, meteoraAwaitingWallet, meteoraPartlyDone,
} from "../../state/approvedCopy";

export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
export const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rawToNumber = (raw: string, decimals: number) => Number(raw) / 10 ** decimals;
const solscan = (signature: string) => `https://solscan.io/tx/${signature}`;
/** A token's approved icon, or the generic one. */
const tokenIconUrl = (mint: string | undefined): string => {
  const icon = mint ? lookupMint(mint)?.icon : undefined;
  return icon ? resolveTokenIcon(icon).url : fallbackTokenUrl;
};

/** What a withdrawal needs from the position's row: its pair, its two tokens, its identity. */
export type MeteoraFlowRow = Pick<WalletPosition, "symbol" | "legs" | "lpPosition">;

export type MeteoraWithdrawPhase =
  | { kind: "amount" }
  | { kind: "preparing" }
  | { kind: "review" }
  | { kind: "refreshing" }
  | { kind: "awaiting"; index: number }
  | { kind: "confirming"; index: number }
  | { kind: "done" }
  | { kind: "declined" }
  | { kind: "send_failed" }
  | { kind: "chain_failed" }
  | { kind: "pending" }
  | { kind: "partial"; done: number };

export type MeteoraWithdrawFlow = ReturnType<typeof useMeteoraWithdrawFlow>;

export function useMeteoraWithdrawFlow(row: MeteoraFlowRow, opts: { onProgress?: (progress: SwapProgress) => void; demo?: boolean } = {}) {
  const { onProgress, demo = false } = opts;
  const seam = useMeteoraWithdrawSeam();
  const cancelled = useRef(false);
  // Reset on mount too: React's development double-mount runs the cleanup once before the real mount.
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);

  const lp = row.lpPosition!;
  const legs = row.legs ?? [];
  const symbols = row.symbol.split("/");
  const symbolOf = (mint: string) => symbols[legs.findIndex((l) => l.mint === mint)] ?? (mint === WSOL_MINT ? "SOL" : mint.slice(0, 4));
  const rowMints = legs.map((l) => l.mint);

  const [phase, setPhase] = useState<MeteoraWithdrawPhase>({ kind: "amount" });
  const [notice, setNotice] = useState<{ heading: string; body: string } | null>(null);
  const [plan, setPlan] = useState<MeteoraRemovePlan | null>(null);
  const [request, setRequest] = useState<MeteoraRemoveRequest | null>(null);
  const [signatures, setSignatures] = useState<string[]>([]);

  const noticeFor = (error: MeteoraRemoveClientError | "check_failed") =>
    error === "disabled" || error === "no_position" || error === "locked" || error === "too_many_transactions" || error === "check_failed"
      ? METEORA_PLAN_NOTICE[error] : METEORA_PLAN_NOTICE.unavailable;

  /** Ask our server for a plan, and check it here before anything else happens. */
  const preparePlan = async (req: MeteoraRemoveRequest): Promise<MeteoraRemovePlan | { error: MeteoraRemoveClientError | "check_failed" }> => {
    const res = await seam.fetchPlan(req);
    if (!res.ok) return { error: res.error };
    return checkMeteoraRemovePlan(res.plan, req, rowMints) ? res.plan : { error: "check_failed" };
  };

  /** The plan for this share of the position (basis points), then the review. A refusal comes back as the notice. */
  const start = async (bps: number) => {
    if (seam.walletPublicKey == null) { setNotice(METEORA_NO_WALLET); return; }
    const req: MeteoraRemoveRequest = { actionId: `meteora-withdraw:${lp.position}:${bps}`, walletPublicKey: seam.walletPublicKey, poolType: lp.poolType, position: lp.position, bps };
    setNotice(null);
    setPhase({ kind: "preparing" });
    const result = await preparePlan(req);
    if (cancelled.current) return;
    if ("error" in result) { setNotice(noticeFor(result.error)); setPhase({ kind: "amount" }); return; }
    setRequest(req);
    setPlan(result);
    setPhase({ kind: "review" });
  };

  // Not sent (the wallet couldn't send it): Try Again asks the server for a fresh plan and shows it, as the lending
  // flow's Try Again does. Nothing is sent until Approve is pressed again.
  const retry = async () => {
    if (request == null) { setPhase({ kind: "amount" }); return; }
    setPhase({ kind: "refreshing" }); // the review, with Approve spinning, until the fresh plan replaces it
    const fresh = await preparePlan(request);
    if (cancelled.current) return;
    if ("error" in fresh) { setPlan(null); setNotice(noticeFor(fresh.error)); setPhase({ kind: "amount" }); return; }
    setPlan(fresh);
    setPhase({ kind: "review" });
  };

  const waitForChain = async (signature: string): Promise<"confirmed" | "failed" | "pending"> => {
    const startedAt = Date.now();
    while (!cancelled.current && Date.now() - startedAt < CONFIRMATION_DEADLINE_MS) {
      const r = await seam.confirm(signature);
      if (r.ok && r.state === "confirmed") return "confirmed";
      if (r.ok && (r.state === "failed" || r.state === "expired")) return "failed";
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
      if ("error" in fresh) { setPlan(null); setNotice(noticeFor(fresh.error)); setPhase({ kind: "amount" }); return; }
      setPlan(fresh);
      setPhase({ kind: "review" });
      return;
    }
    const sent: string[] = [];
    for (let i = 0; i < current.transactions.length; i++) {
      setPhase({ kind: "awaiting", index: i });
      const outcome = await seam.send(current.transactions[i]);
      if (cancelled.current) return;
      if (outcome.kind !== "submitted") {
        if (i > 0) { setPhase({ kind: "partial", done: i }); onProgress?.("landed"); return; }
        setPhase({ kind: outcome.kind === "declined" ? "declined" : "send_failed" });
        return;
      }
      sent.push(outcome.signature);
      setSignatures([...sent]);
      onProgress?.("sent");
      setPhase({ kind: "confirming", index: i });
      const landed = await waitForChain(outcome.signature);
      if (cancelled.current) return;
      if (landed === "pending") { setPhase({ kind: "pending" }); return; }
      if (landed === "failed") {
        if (i > 0) { setPhase({ kind: "partial", done: i }); onProgress?.("landed"); return; }
        setPhase({ kind: "chain_failed" });
        return;
      }
    }
    onProgress?.("landed");
    setPhase({ kind: "done" });
  };

  /** Past the amount: a plan is being reviewed, sent, or has ended. */
  const inStep = phase.kind !== "amount" && phase.kind !== "preparing";
  const busy = phase.kind === "awaiting" || phase.kind === "confirming" || phase.kind === "refreshing";
  const ended = phase.kind === "done" || phase.kind === "chain_failed" || phase.kind === "pending" || phase.kind === "partial";
  /** Back to where the amount was chosen — offered only while nothing has been sent. */
  const back = phase.kind === "review" || phase.kind === "declined" || phase.kind === "send_failed"
    ? () => { setPhase({ kind: "amount" }); setPlan(null); setSignatures([]); }
    : null;
  /** The step's own title (the review, or how it ended); null while the amount is still being chosen. */
  const stepTitle = !inStep ? null : phase.kind === "done" ? METEORA_DONE_TITLE : phase.kind === "declined" ? METEORA_DECLINED_TITLE
    : phase.kind === "send_failed" ? lendFailureCopy("withdraw", "submit_failed").title : METEORA_REVIEW_TITLE;
  const stepLabel = phase.kind === "awaiting" ? meteoraAwaitingWallet(phase.index + 1, plan?.transactions.length ?? 1)
    : phase.kind === "confirming" ? METEORA_CONFIRMING : phase.kind === "refreshing" ? METEORA_PREPARING : null;

  // What the plan pays, one card per token (Ashot, 2026-12-11): the amount, and its dollar value under it when the
  // server had a price. A SOL side arrives unwrapped, as SOL — with a closed position's deposit, before the fee.
  const receiveCards = (p: MeteoraRemovePlan): Array<{ symbol: string; amount: string; usd: string | null }> => {
    const usdOf = (tokens: number, price: number | null) => (price != null ? usdCents(tokens * price) : null);
    return legs.map((l) => {
      const symbol = symbolOf(l.mint);
      if (l.mint === WSOL_MINT) {
        const sol = BigInt(p.solDeltaLamports) + BigInt(p.networkFeeLamports);
        const tokens = Number(sol > 0n ? sol : 0n) / 1e9;
        const price = p.receive.find((r) => r.mint === WSOL_MINT)?.priceUsd ?? p.solPriceUsd;
        return { symbol, amount: `${fmt(tokens)} ${symbol}`, usd: usdOf(tokens, price) };
      }
      const r = p.receive.find((x) => x.mint === l.mint);
      const tokens = r ? rawToNumber(r.raw, r.decimals) : 0;
      return { symbol, amount: `${fmt(tokens)} ${symbol}`, usd: usdOf(tokens, r?.priceUsd ?? null) };
    });
  };
  const depositBack = (p: MeteoraRemovePlan): string | null => {
    if (rowMints.includes(WSOL_MINT) || !p.closes) return null;
    const back = BigInt(p.solDeltaLamports) + BigInt(p.networkFeeLamports);
    return back > 0n ? `${fmt(Number(back) / 1e9)} SOL` : null;
  };

  return {
    phase, setPhase, notice, setNotice, plan, signatures, legs, symbolOf,
    start, retry, approve, inStep, busy, ended, back, stepTitle, stepLabel, receiveCards, depositBack, demo,
  };
}

/** The review and the endings of a withdrawal (flow.inStep). Cancel, Close and Done call onClose. */
export function MeteoraWithdrawSteps({ flow, onClose }: { flow: MeteoraWithdrawFlow; onClose: () => void }) {
  const { phase, setPhase, plan, signatures, legs, busy, stepLabel, receiveCards, depositBack, demo } = flow;
  // The app's SOL formatter: a fee of 5,000 lamports reads "0.000005 SOL", never "0 SOL".
  const feeText = (p: MeteoraRemovePlan) => `${formatSolFromLamports(p.networkFeeLamports) ?? "—"} SOL`;
  // Under the fee, its dollar value as on the other confirm steps ("<$0.01" for a sub-cent fee).
  const feeUsd = (p: MeteoraRemovePlan) => (p.solPriceUsd != null ? formatFeeUsd((Number(p.networkFeeLamports) / 1e9) * p.solPriceUsd) : null);

  if (plan && (phase.kind === "review" || busy)) {
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={METEORA_REVIEW_TITLE}>
          <dl className="review-modal__metrics swap-confirm__terms">
            {receiveCards(plan).map((c) => (
              <div key={c.symbol} className="review-modal__metric">
                <dt className="review-modal__metric-label">{meteoraReceiveLabel(c.symbol)}</dt>
                <dd className="review-modal__metric-value">
                  {c.amount}
                  {c.usd && <span className="swap-confirm__value-usd">{c.usd}</span>}
                </dd>
              </div>
            ))}
            <div className="review-modal__metric">
              <dt className="review-modal__metric-label">{METEORA_POSITION_LABEL}</dt>
              <dd className="review-modal__metric-value">{plan.closes ? METEORA_POSITION_CLOSES : METEORA_POSITION_STAYS}</dd>
            </div>
            {depositBack(plan) && (
              <div className="review-modal__metric">
                <dt className="review-modal__metric-label">{METEORA_DEPOSIT_BACK_LABEL}</dt>
                <dd className="review-modal__metric-value">{depositBack(plan)}</dd>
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
    // DECLINED IN THE WALLET — as on every other flow (Ashot, 2026-12-12): the cross, the shared sentence, and Close
    // beside the way back to the review (not Cancel: the request was already canceled). The review shows the same plan;
    // Approve asks for a fresh one first if it has aged.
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
  if (phase.kind === "send_failed") {
    // NOT SENT — the wallet couldn't send it — as on the lending flow: the warning, its words, and Try Again beside
    // Cancel. The first transaction failed to go out, so nothing reached the chain.
    return (
      <>
        <section className="review-modal__section swap-confirm" aria-label={lendFailureCopy("withdraw", "submit_failed").title}>
          <span className="swap-confirm__alert swap-confirm__alert--warning" aria-hidden="true"><ButtonIcon src={alertCircleUrl} size={40} /></span>
          <p className="modal__intro">{lendFailureCopy("withdraw", "submit_failed").desc}</p>
        </section>
        <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose}
          primary={{ kind: "button", label: LEND_RETRY_LABEL, onClick: () => { void flow.retry(); } }} />
      </>
    );
  }
  if (phase.kind === "done" && plan) {
    // THE SUCCESS SCREEN, as on the other flows (Ashot, 2026-12-11): the mark, "You withdrew", each token on its own
    // line with its icon, a note — and View on Solscan beside Done.
    return (
      <>
        <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={METEORA_DONE_TITLE}>
          <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true">
            <ButtonIcon src={checkBadgeUrl} size={40} />
          </span>
          <div className="swap-confirm__settled-block">
            <p className="swap-confirm__settled-label">{METEORA_DONE_LABEL}</p>
            {receiveCards(plan).map((c, i) => (
              <p key={c.symbol} className="swap-confirm__settled-amount">
                <img className="swap-confirm__settled-icon" src={tokenIconUrl(legs[i]?.mint)} alt="" width={24} height={24} />
                <span>{c.amount}</span>
              </p>
            ))}
            <p className="swap-confirm__settled-swapped">{METEORA_DONE_BODY}</p>
          </div>
        </section>
        <ModalActionsFooter
          secondary={signatures.length > 0
            ? { kind: "external-link", label: METEORA_VIEW_TRANSACTION, href: solscan(signatures[signatures.length - 1]), newTab: true, ariaLabel: `${METEORA_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
            : { kind: "button", label: "Close", onClick: onClose }}
          primary={{ kind: "button", label: "Done", onClick: onClose }}
        />
      </>
    );
  }
  // The other endings, as the lending flow's: the mark, what happened, the transaction on Solscan, Close.
  const mark = phase.kind === "pending" ? { kind: "clock", glyph: clockUrl }
    : phase.kind === "chain_failed" ? { kind: "cross", glyph: xCircleUrl } : { kind: "warning", glyph: alertCircleUrl };
  const text = phase.kind === "pending" ? METEORA_STILL_CONFIRMING
    : phase.kind === "chain_failed" ? METEORA_CHAIN_FAILED : phase.kind === "partial" ? meteoraPartlyDone(phase.done, plan?.transactions.length ?? phase.done) : METEORA_PLAN_NOTICE.unavailable.body;
  return (
    <>
      <section className="review-modal__section swap-confirm" aria-label={METEORA_REVIEW_TITLE}>
        <span className={`swap-confirm__alert swap-confirm__alert--${mark.kind}`} aria-hidden="true"><ButtonIcon src={mark.glyph} size={40} /></span>
        <p className="modal__intro">{text}</p>
        {signatures.length > 0 && (
          <p className="swap-confirm__transaction"><a href={solscan(signatures[signatures.length - 1])} target="_blank" rel="noopener noreferrer">{METEORA_VIEW_TRANSACTION}</a></p>
        )}
      </section>
      <div className="review-modal__footer review-modal__footer--actions">
        <button type="button" className="review-modal__tertiary-action" onClick={onClose}>Close</button>
      </div>
    </>
  );
}
