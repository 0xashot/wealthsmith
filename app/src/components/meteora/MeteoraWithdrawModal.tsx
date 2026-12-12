/**
 * MeteoraWithdrawModal — Withdraw from a Meteora DLMM or DAMM v2 position, from its Portfolio row (2026-12-11).
 *
 * Ashot's choices: the word "Withdraw" (as on the other yield rows) and a PERCENTAGE of the position — 25% / 50% /
 * 75% / Max, or any percentage typed. Max also collects the unclaimed fees and closes the position.
 *
 *   1. THE AMOUNT — the percentage, what the row's own figures say it returns (an estimate), and Withdraw.
 *   2. REVIEW WITHDRAWAL — the plan our server built, checked here AGAIN before the wallet is asked
 *      (checkMeteoraRemovePlan): what it pays exactly, whether the position closes, the network fee, how many
 *      approvals. Approve sends each transaction to the wallet in turn and waits for the chain to confirm it.
 *   3. THE ENDING — completed (with the transaction(s) on Solscan), declined (Close, or back to the review), not sent
 *      (Cancel, or Try Again with a fresh plan), didn't go through,
 *      partly done, or still confirming.
 *
 * The plan lives 25 seconds; Approve on an aged plan asks for a fresh one first and shows it. The wallet signs and
 * sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter from "../ModalActionsFooter";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { lookupMint } from "../../wallet/walletPosition";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import type { WalletPosition } from "../../wallet/walletPosition";
import { useMeteoraWithdrawSeam } from "./meteoraWithdrawSeam";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import type { MeteoraRemovePlan, MeteoraRemoveRequest } from "../../suggestions/meteoraExecution/meteoraRemoveContracts";
import { checkMeteoraRemovePlan, meteoraWithdrawEstimate, sanitizeWithdrawPercent, withdrawPercentToBps, type MeteoraRemoveClientError } from "../../suggestions/meteoraExecution/meteoraRemoveApi";
import {
  LEND_AMOUNT_FIELD_LABEL, METEORA_CHAIN_FAILED, METEORA_CONFIRMING, METEORA_DECLINED_TITLE, METEORA_DEMO_APPROVE_DISABLED, METEORA_REVIEW_AGAIN_LABEL, WALLET_DECLINED_DESC,
  METEORA_DEPOSIT_BACK_LABEL, METEORA_DONE_BODY, METEORA_DONE_LABEL, METEORA_DONE_TITLE, METEORA_INVALID_PERCENT, METEORA_NO_WALLET, METEORA_PERCENT_CHOICES,
  METEORA_PLAN_NOTICE, METEORA_POSITION_CLOSES, METEORA_POSITION_LABEL, METEORA_POSITION_STAYS, METEORA_PREPARING, 
  METEORA_REVIEW_TITLE, METEORA_STILL_CONFIRMING, LEND_CANCEL_LABEL, LEND_RETRY_LABEL, lendFailureCopy, METEORA_VIEW_TRANSACTION, METEORA_WITHDRAW_LABEL,
  LEND_NETWORK_FEE_LABEL, SWAP_CONFIRM_BACK_LABEL, meteoraReceiveLabel, meteoraAvailableText, meteoraAwaitingWallet, meteoraEstimateText,
  meteoraPartlyDone, meteoraPercentAccessibleName, meteoraWithdrawDescription, meteoraWithdrawTitle,
} from "../../state/approvedCopy";

const WSOL_MINT = "So11111111111111111111111111111111111111112";
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
const usdCents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rawToNumber = (raw: string, decimals: number) => Number(raw) / 10 ** decimals;
const solscan = (signature: string) => `https://solscan.io/tx/${signature}`;
/** A token's approved icon, or the generic one. */
const tokenIconUrl = (mint: string | undefined): string => {
  const icon = mint ? lookupMint(mint)?.icon : undefined;
  return icon ? resolveTokenIcon(icon).url : fallbackTokenUrl;
};

type Phase =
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

interface Props {
  /** A Meteora row with its own position (lpPosition) and its two legs. */
  row: WalletPosition;
  onClose: () => void;
  /** A transaction was sent, and later the whole withdrawal landed: the host reads the wallet again. */
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
}

export default function MeteoraWithdrawModal({ row, onClose, onProgress, demo = false }: Props) {
  useScrollLock();
  const seam = useMeteoraWithdrawSeam();
  const titleId = useId();
  const fieldId = useId();
  const noteId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  // Reset on mount too: React's development double-mount runs the cleanup once before the real mount.
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  useEffect(() => { closeRef.current?.focus(); }, []);

  const lp = row.lpPosition!;
  const legs = row.legs ?? [];
  const symbols = row.symbol.split("/");
  const symbolOf = (mint: string) => symbols[legs.findIndex((l) => l.mint === mint)] ?? (mint === WSOL_MINT ? "SOL" : mint.slice(0, 4));
  const rowMints = legs.map((l) => l.mint);

  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "amount" });
  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [unit, setUnit] = useState<{ left: number; font: string; fontVariantNumeric: string } | null>(null);
  // Where the "%" goes: the field's left padding plus the typed text's width (or the placeholder's), plus a hair.
  useLayoutEffect(() => {
    const input = inputRef.current, measure = measureRef.current;
    if (!input || !measure) return;
    const style = getComputedStyle(input);
    // The field's whole type — including its equal-width digits — so the measured width is the drawn one.
    measure.style.font = style.font;
    measure.style.fontVariantNumeric = style.fontVariantNumeric;
    measure.style.fontFeatureSettings = style.fontFeatureSettings;
    measure.style.letterSpacing = style.letterSpacing;
    setUnit({
      left: parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth) + measure.getBoundingClientRect().width + 1,
      font: style.font,
      fontVariantNumeric: style.fontVariantNumeric,
    });
  }, [text, phase.kind]);
  const [notice, setNotice] = useState<{ heading: string; body: string } | null>(null);
  const [plan, setPlan] = useState<MeteoraRemovePlan | null>(null);
  const [request, setRequest] = useState<MeteoraRemoveRequest | null>(null);
  const [signatures, setSignatures] = useState<string[]>([]);
  const bps = withdrawPercentToBps(text);
  const picked = METEORA_PERCENT_CHOICES.find((c) => bps === c.bps)?.bps ?? null;
  const estimate = useMemo(() => (bps != null ? meteoraWithdrawEstimate(row, bps) : null), [row, bps]);
  const estimateTokens = estimate ? estimate.legs.map((l) => `${fmt(l.uiAmount)} ${symbolOf(l.mint)}`).join(" + ") : null;
  const invalid = text !== "" && bps == null;

  const noticeFor = (error: MeteoraRemoveClientError | "check_failed") =>
    error === "disabled" || error === "no_position" || error === "locked" || error === "too_many_transactions" || error === "check_failed"
      ? METEORA_PLAN_NOTICE[error] : METEORA_PLAN_NOTICE.unavailable;

  /** Ask our server for a plan, and check it here before anything else happens. */
  const preparePlan = async (req: MeteoraRemoveRequest): Promise<MeteoraRemovePlan | { error: MeteoraRemoveClientError | "check_failed" }> => {
    const res = await seam.fetchPlan(req);
    if (!res.ok) return { error: res.error };
    return checkMeteoraRemovePlan(res.plan, req, rowMints) ? res.plan : { error: "check_failed" };
  };

  const start = async () => {
    if (bps == null) return;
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

  const inStep = phase.kind !== "amount" && phase.kind !== "preparing";
  const busy = phase.kind === "awaiting" || phase.kind === "confirming" || phase.kind === "refreshing";
  const ended = phase.kind === "done" || phase.kind === "chain_failed" || phase.kind === "pending" || phase.kind === "partial";
  const back = phase.kind === "review" || phase.kind === "declined" || phase.kind === "send_failed"
    ? () => { setPhase({ kind: "amount" }); setPlan(null); setSignatures([]); }
    : null;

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
  // The app's SOL formatter: a fee of 5,000 lamports reads "0.000005 SOL", never "0 SOL".
  const feeText = (p: MeteoraRemovePlan) => `${formatSolFromLamports(p.networkFeeLamports) ?? "—"} SOL`;
  // Under the fee, its dollar value as on the other confirm steps ("<$0.01" for a sub-cent fee).
  const feeUsd = (p: MeteoraRemovePlan) => (p.solPriceUsd != null ? formatFeeUsd((Number(p.networkFeeLamports) / 1e9) * p.solPriceUsd) : null);

  const pair = row.symbol;
  const title = phase.kind === "done" ? METEORA_DONE_TITLE : phase.kind === "declined" ? METEORA_DECLINED_TITLE
    : phase.kind === "send_failed" ? lendFailureCopy("withdraw", "submit_failed").title : inStep ? METEORA_REVIEW_TITLE : meteoraWithdrawTitle(pair);
  const stepLabel = phase.kind === "awaiting" ? meteoraAwaitingWallet(phase.index + 1, plan?.transactions.length ?? 1)
    : phase.kind === "confirming" ? METEORA_CONFIRMING : phase.kind === "refreshing" ? METEORA_PREPARING : null;

  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal review-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <div className="review-modal__heading">
            <div className="review-modal__subpage-heading">
              {inStep && !ended && (
                <button type="button" className="review-modal__back" onClick={back ?? undefined} disabled={back == null} aria-label={SWAP_CONFIRM_BACK_LABEL}>
                  <ButtonIcon src={chevronLeftUrl} size={18} />
                </button>
              )}
              <h2 id={titleId} className="modal__title">{title}</h2>
            </div>
          </div>
          <button ref={closeRef} type="button" className="modal__close" aria-label="Close" onClick={onClose} disabled={busy}>
            <ButtonIcon src={closeUrl} size={18} />
          </button>
        </div>

        {!inStep ? (
          <>
            <div className="review-modal__body">
              <section className="review-modal__section" aria-label="Withdrawal">
                <p className="modal__intro">{meteoraWithdrawDescription(pair)}</p>
              </section>
              <section className="review-modal__section" aria-label="Amount">
                <div className="goal-field lend-amount lend-amount--quick">
                  <div className="lend-amount__top">
                    <label className="goal-field__label" htmlFor={fieldId}>{LEND_AMOUNT_FIELD_LABEL}</label>
                    <span className="goal-field__helper">{meteoraAvailableText(row.amount)}</span>
                  </div>
                  <div className="lend-amount__control">
                    <input
                      ref={inputRef} id={fieldId} type="text" inputMode="decimal" autoComplete="off" placeholder="0" className="goal-input lend-amount__input meteora-withdraw__input"
                      value={text} disabled={phase.kind === "preparing"} aria-invalid={invalid ? true : undefined} aria-describedby={noteId}
                      onChange={(e) => { setText(sanitizeWithdrawPercent(e.target.value)); setNotice(null); }}
                    />
                    {/* "%" right after the number (Ashot, 2026-12-11): an invisible copy of the text, in the field's own
                        font, says how wide it is. */}
                    <span ref={measureRef} className="lend-amount__measure" aria-hidden="true">{text || "0"}</span>
                    {/* Same type and colour as the number; grey with the placeholder, like it. */}
                    <span className={`lend-amount__unit lend-amount__unit--follow${text ? " lend-amount__unit--filled" : ""}`} aria-hidden="true"
                      style={unit ? { left: unit.left, font: unit.font, fontVariantNumeric: unit.fontVariantNumeric } : undefined}>%</span>
                    {/* 25% / 50% / 75% / Max inside the field, as Min and Max are on the other amount screens (Ashot, 2026-12-11). */}
                    <span className="lend-amount__quick" role="group" aria-label="Quick amounts">
                      {METEORA_PERCENT_CHOICES.map((c) => (
                        <button key={c.bps} type="button" className="lend-amount__max" aria-pressed={picked === c.bps}
                          aria-label={meteoraPercentAccessibleName(c.label)} disabled={phase.kind === "preparing"}
                          onClick={() => { setText(String(c.bps / 100)); setNotice(null); }}>
                          {c.label}
                        </button>
                      ))}
                    </span>
                  </div>
                  <div id={noteId} className="lend-amount__note" aria-live="polite">
                    {invalid ? (
                      <p className="goal-field__error">{METEORA_INVALID_PERCENT}</p>
                    ) : estimateTokens ? (
                      <p className="goal-field__helper">
                        {meteoraEstimateText(estimateTokens)}{estimate?.valueUsd != null ? ` ≈ ${usdCents(estimate.valueUsd)}` : ""}
                      </p>
                    ) : (
                      <p className="goal-field__helper">{" "}</p>
                    )}
                  </div>
                </div>
              </section>
              {notice && <InfoBanner title={notice.heading} description={notice.body} />}
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={phase.kind === "preparing"}>Cancel</button>
              {phase.kind === "preparing" ? (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span className="cta-hold__label" aria-hidden="true">{METEORA_WITHDRAW_LABEL}</span>
                  <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  <span role="status" aria-live="polite" className="sr-only">{METEORA_PREPARING}</span>
                </button>
              ) : bps != null ? (
                <button type="button" className="review-modal__primary-action" onClick={() => { void start(); }}><span>{METEORA_WITHDRAW_LABEL}</span></button>
              ) : (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>{METEORA_WITHDRAW_LABEL}</span></button>
              )}
            </div>
          </>
        ) : plan && (phase.kind === "review" || busy) ? (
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
                <button type="button" className="review-modal__primary-action" onClick={() => { void approve(); }}><span>Approve</span></button>
              )}
            </div>
          </>
        ) : phase.kind === "declined" ? (
          // DECLINED IN THE WALLET — as on every other flow (Ashot, 2026-12-12): the cross, the shared sentence, and
          // Close beside the way back to the review (not Cancel: the request was already canceled). The review shows the
          // same plan; Approve asks for a fresh one first if it has aged.
          <>
            <section className="review-modal__section swap-confirm" aria-label={METEORA_DECLINED_TITLE}>
              <span className="swap-confirm__alert swap-confirm__alert--cross" aria-hidden="true"><ButtonIcon src={xCircleUrl} size={40} /></span>
              <p className="modal__intro">{WALLET_DECLINED_DESC}</p>
            </section>
            <ModalActionsFooter secondaryLabel="Close" onSecondary={onClose}
              primary={{ kind: "button", label: METEORA_REVIEW_AGAIN_LABEL, onClick: () => setPhase(plan ? { kind: "review" } : { kind: "amount" }) }} />
          </>
        ) : phase.kind === "send_failed" ? (
          // NOT SENT — the wallet couldn't send it — as on the lending flow: the warning, its words, and Try Again beside
          // Cancel. The first transaction failed to go out, so nothing reached the chain.
          <>
            <section className="review-modal__section swap-confirm" aria-label={lendFailureCopy("withdraw", "submit_failed").title}>
              <span className="swap-confirm__alert swap-confirm__alert--warning" aria-hidden="true"><ButtonIcon src={alertCircleUrl} size={40} /></span>
              <p className="modal__intro">{lendFailureCopy("withdraw", "submit_failed").desc}</p>
            </section>
            <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose}
              primary={{ kind: "button", label: LEND_RETRY_LABEL, onClick: () => { void retry(); } }} />
          </>
        ) : phase.kind === "done" && plan ? (
          // THE SUCCESS SCREEN, as on the other flows (Ashot, 2026-12-11): the mark, "You withdrew", each token on its
          // own line with its icon, a note — and View on Solscan beside Done.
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
        ) : (
          // The other endings, as the lending flow's: the mark, what happened, the transaction on Solscan, Close.
          <>
            <section className="review-modal__section swap-confirm" aria-label={METEORA_REVIEW_TITLE}>
              {(() => {
                const mark = phase.kind === "pending" ? { kind: "clock", glyph: clockUrl }
                  : phase.kind === "chain_failed" ? { kind: "cross", glyph: xCircleUrl } : { kind: "warning", glyph: alertCircleUrl };
                const text = phase.kind === "pending" ? METEORA_STILL_CONFIRMING
                  : phase.kind === "chain_failed" ? METEORA_CHAIN_FAILED : phase.kind === "partial" ? meteoraPartlyDone(phase.done, plan?.transactions.length ?? phase.done) : METEORA_PLAN_NOTICE.unavailable.body;
                return (
                  <>
                    <span className={`swap-confirm__alert swap-confirm__alert--${mark.kind}`} aria-hidden="true"><ButtonIcon src={mark.glyph} size={40} /></span>
                    <p className="modal__intro">{text}</p>
                  </>
                );
              })()}
              {signatures.length > 0 && (
                <p className="swap-confirm__transaction"><a href={solscan(signatures[signatures.length - 1])} target="_blank" rel="noopener noreferrer">{METEORA_VIEW_TRANSACTION}</a></p>
              )}
            </section>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
