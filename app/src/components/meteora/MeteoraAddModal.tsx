/**
 * MeteoraAddModal — Add to a Meteora DLMM or DAMM v2 position the wallet already holds, from its Portfolio row
 * (2026-12-12). Its range is kept: one token's amount is typed and the other FOLLOWS (our server's quote — DLMM spread
 * evenly across the range, DAMM v2 the pool's own deposit quote). Max = the most that fits both of the wallet's SPARE
 * amounts (USDC above the Safety Buffer, SOL less the 0.1 SOL fee reserve). When today's price is outside the range,
 * only one token can go in, and the other field says so.
 *
 * AMENDED 2026-12-15 (the owner: "align Meteora to it as well" — Orca's Add, approved today): every banner sits right
 * under the description; while the other amount is being updated, Add shows its loading state (no "Updating amount"
 * line); "No … to spare" is derived from the Max quote (no click can clear it) and every field and quick button is
 * disabled then; outside the range, the reason is a TOOLTIP on the greyed field of the token that cannot go in (hover
 * or keyboard focus), not a paragraph, and that field's 25% / 50% / 75% / Max stay, disabled. The review is unchanged.
 *
 *   1. THE AMOUNTS — two fields; typing in one fills the other; Add asks for the plan.
 *   2. REVIEW ADD — the plan our server built, checked here AGAIN before the wallet is asked (checkMeteoraAddPlan): what
 *      goes in exactly (the simulation's figures), the range unchanged, the network fee. Approve → the wallet → the chain.
 *   3. THE ENDING — added (Solscan), declined (Close, or back to the review), not sent (Cancel, or Try Again), didn't go
 *      through, or still confirming — as Withdraw's.
 *
 * The plan lives 25 seconds; Approve on an aged plan asks for a fresh one first and shows it. The wallet signs and
 * sends; WealthSmith never signs. Demo Mode: Approve is disabled.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import ButtonIcon from "../ButtonIcon";
import InfoBanner from "../InfoBanner";
import ModalActionsFooter from "../ModalActionsFooter";
import { useScrollLock } from "../useScrollLock";
import closeUrl from "../../../../assets/icons/ui/close.svg";
import chevronLeftUrl from "../../../../assets/icons/ui/chevron-left.svg";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";
import type { WalletPosition } from "../../wallet/walletPosition";
import type { SwapProgress } from "../swapExecution/SwapExecutionSection";
import { useMeteoraWithdrawSeam } from "./meteoraWithdrawSeam";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import type { MeteoraAddPlan, MeteoraAddQuote, MeteoraAddRequest } from "../../suggestions/meteoraExecution/meteoraAddContracts";
import { checkMeteoraAddPlan, checkMeteoraAddQuote, meteoraAddLimits, parseTokenInput, rawToDisplayInput, rawToInput, sanitizeTokenInput, type MeteoraAddClientError } from "../../suggestions/meteoraExecution/meteoraAddApi";
import { WSOL_MINT, fmt, usdCents } from "./MeteoraWithdrawFlow";
import {
  LEND_CANCEL_LABEL, LEND_MAX_LABEL, LEND_NETWORK_FEE_LABEL, LEND_RETRY_LABEL, METEORA_ADD_CHAIN_FAILED, METEORA_ADD_DECLINED_TITLE, METEORA_ADD_DONE_LABEL,
  METEORA_ADD_DONE_TITLE, METEORA_ADD_LABEL, METEORA_ADD_NOTICE, METEORA_ADD_NOT_SENT_DESC, METEORA_ADD_NOT_SENT_TITLE, METEORA_ADD_QUOTING, METEORA_ADD_RANGE_LABEL,
  METEORA_ADD_RANGE_VALUE, METEORA_ADD_REVIEW_TITLE, METEORA_ADD_PERCENT_CHOICES, meteoraAddTotal, METEORA_ADD_SPARE_TOOLTIP, METEORA_CONFIRMING, METEORA_DEMO_APPROVE_DISABLED, METEORA_PREPARING,
  METEORA_STILL_CONFIRMING, METEORA_VIEW_TRANSACTION, SWAP_CONFIRM_BACK_LABEL, WALLET_DECLINED_DESC, meteoraAddAvailable, meteoraAddDescription, meteoraAddDoneBody,
  meteoraAddOneSide, meteoraAddOverLimit, meteoraAddNoneSpare, meteoraAddNothingSpare, meteoraAddTitle, meteoraAddYouAdd, meteoraAwaitingWallet,
  ORCA_ADD_FIELD_NOT_TAKEN,
} from "../../state/approvedCopy";

const QUOTE_DEBOUNCE_MS = 450;
const solscan = (signature: string) => `https://solscan.io/tx/${signature}`;

type Phase =
  | { kind: "amount" } | { kind: "preparing" } | { kind: "review" } | { kind: "refreshing" } | { kind: "awaiting" } | { kind: "confirming" }
  | { kind: "done" } | { kind: "declined" } | { kind: "send_failed" } | { kind: "chain_failed" } | { kind: "pending" };

type Notice = { heading: string; body: string };
const noticeFor = (error: MeteoraAddClientError | "check_failed" | "no_wallet"): Notice | null =>
  error === "aborted" ? null
    : error === "disabled" || error === "no_position" || error === "over_limit" || error === "wrong_side" || error === "nothing_to_add" || error === "check_failed" || error === "no_wallet"
      ? METEORA_ADD_NOTICE[error] : METEORA_ADD_NOTICE.unavailable;

interface Props {
  /** A Meteora DLMM / DAMM v2 row with its own position (lpPosition) and its two tokens (in the pool's order). */
  row: WalletPosition;
  /** The wallet's liquid rows — what it can spare is read from them. */
  walletPositions: readonly WalletPosition[];
  /** The wallet's USDC above the Safety Buffer (raw); null = not known → no USDC is spare. */
  aboveBufferRaw: string | null;
  onClose: () => void;
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
}

export default function MeteoraAddModal({ row, walletPositions, aboveBufferRaw, onClose, onProgress, demo = false }: Props) {
  useScrollLock();
  const seam = useMeteoraWithdrawSeam();
  const titleId = useId();
  const fieldA = useId();
  const fieldB = useId();
  const noteId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  useEffect(() => { closeRef.current?.focus(); }, []);

  const lp = row.lpPosition!;
  const poolType = lp.poolType === "damm_v2" ? "damm_v2" : "dlmm";
  const legs = row.legs ?? [];
  const mints = [legs[0]?.mint ?? "", legs[1]?.mint ?? ""] as const;
  const symbols = row.symbol.split("/");
  const sym = (i: 0 | 1) => symbols[i] ?? (mints[i] === WSOL_MINT ? "SOL" : mints[i].slice(0, 4));
  const limits = useMemo(() => meteoraAddLimits(mints, walletPositions, aboveBufferRaw), [mints[0], mints[1], walletPositions, aboveBufferRaw]); // eslint-disable-line react-hooks/exhaustive-deps

  const [phase, setPhase] = useState<Phase>({ kind: "amount" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [texts, setTexts] = useState<[string, string]>(["", ""]);
  /** Which field leads (the other follows), or Max. */
  const [lead, setLead] = useState<"a" | "b" | "max" | null>(null);
  const [quote, setQuote] = useState<MeteoraAddQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  /** From the first quote (Max): which tokens the range takes, and each token's decimals. */
  const [shape, setShape] = useState<{ sides: MeteoraAddQuote["sides"]; decimals: [number, number]; maxA: string; maxB: string } | null>(null);
  /** The quick amount last picked (25 / 50), or null — Max is `lead === "max"`. */
  const [pickedPct, setPickedPct] = useState<number | null>(null);
  const [plan, setPlan] = useState<MeteoraAddPlan | null>(null);
  const [request, setRequest] = useState<MeteoraAddRequest | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const quoteSeq = useRef(0);

  const requestFor = (mode: "quote" | "plan", input: MeteoraAddRequest["input"]): MeteoraAddRequest | null =>
    seam.walletPublicKey == null ? null : { actionId: `meteora-add:${lp.position}`, walletPublicKey: seam.walletPublicKey, poolType, position: lp.position, mode, input, limits };

  // On open — and AGAIN whenever what the wallet can spare changes (the wallet re-read, e.g. a Kamino deposit's value
  // came back unverified, 2026-12-12) — the Max quote says which tokens the range takes now, each token's decimals and
  // the most that can go in. Amounts typed against the old figures are cleared.
  useEffect(() => {
    setQuote(null);
    setTexts(["", ""]);
    setLead(null);
    setPickedPct(null);
    setFieldError(null);
    setNotice(null);
    const req = requestFor("quote", { max: true });
    if (req == null) { setNotice(noticeFor("no_wallet")); return; }
    void seam.fetchAdd(req).then((res) => {
      if (cancelled.current) return;
      if (!res.ok || !("quote" in res)) { if (!res.ok) setNotice(noticeFor(res.error)); return; }
      if (!checkMeteoraAddQuote(res.quote, req, mints)) { setNotice(noticeFor("check_failed")); return; }
      setShape({ sides: res.quote.sides, decimals: [res.quote.tokenA.decimals, res.quote.tokenB.decimals], maxA: res.quote.amountA, maxB: res.quote.amountB });
      // Nothing can go in: the banner saying which token is missing is DERIVED from this quote below (nothingSpareNotice).
    });
  }, [limits.a, limits.b]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Ask for the amounts: what was typed in one field (or Max) → both. */
  const askQuote = async (input: MeteoraAddRequest["input"], seq: number) => {
    const req = requestFor("quote", input);
    if (req == null || shape == null) return;
    setQuoting(true);
    const res = await seam.fetchAdd(req);
    if (cancelled.current || seq !== quoteSeq.current) return;
    setQuoting(false);
    if (!res.ok || !("quote" in res)) {
      setQuote(null);
      if (res.ok) return;
      if (res.error === "over_limit" && !("max" in input)) {
        // Which side ran over: the typed one, or the one that follows.
        const typedOver = BigInt(input.raw) > BigInt(input.side === "a" ? limits.a : limits.b);
        setFieldError(meteoraAddOverLimit(sym(typedOver ? (input.side === "a" ? 0 : 1) : input.side === "a" ? 1 : 0)));
      } else setNotice(noticeFor(res.error));
      return;
    }
    if (!checkMeteoraAddQuote(res.quote, req, mints)) { setQuote(null); setNotice(noticeFor("check_failed")); return; }
    setQuote(res.quote);
    const [da, db] = shape.decimals;
    setTexts((t) => ("max" in input
      ? [rawToDisplayInput(res.quote.amountA, da, mints[0]), rawToDisplayInput(res.quote.amountB, db, mints[1])]
      : input.side === "a" ? [t[0], rawToDisplayInput(res.quote.amountB, db, mints[1])] : [rawToDisplayInput(res.quote.amountA, da, mints[0]), t[1]]));
  };

  // Typing in one field: after a pause, the other follows.
  useEffect(() => {
    if (lead !== "a" && lead !== "b" || shape == null) return;
    const i = lead === "a" ? 0 : 1;
    const raw = parseTokenInput(texts[i], shape.decimals[i]);
    const seq = ++quoteSeq.current;
    if (raw == null) { setQuote(null); setQuoting(false); return; }
    // Updating (Add spinning) from the first keystroke, through the pause, until the answer is in.
    setQuoting(true);
    const timer = setTimeout(() => { void askQuote({ side: lead, raw: raw.toString() }, seq); }, QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [lead, lead === "a" ? texts[0] : lead === "b" ? texts[1] : "", shape]); // eslint-disable-line react-hooks/exhaustive-deps

  const type = (i: 0 | 1, value: string) => {
    if (shape == null) return;
    const clean = sanitizeTokenInput(value, shape.decimals[i]);
    setNotice(null);
    setFieldError(null);
    setQuote(null);
    setLead(i === 0 ? "a" : "b");
    setPickedPct(null);
    setTexts((t) => (i === 0 ? [clean, shape.sides === "both" ? "" : t[1]] : [shape.sides === "both" ? "" : t[0], clean]));
  };
  // 25% / 50% / 75%: that share of Max (the most you can spare) in THIS field's token, shown at once; the other field
  // follows, as when typed (Ashot, 2026-12-12: USDC's 25% showed 0 while it led with SOL).
  const pickPct = (i: 0 | 1, pct: number) => {
    if (shape == null) return;
    const side: "a" | "b" = i === 0 ? "a" : "b";
    const raw = (BigInt(side === "a" ? shape.maxA : shape.maxB) * BigInt(pct)) / 100n;
    if (raw === 0n) { setFieldError(meteoraAddNoneSpare(sym(i))); return; }
    setNotice(null);
    setFieldError(null);
    setQuote(null);
    setPickedPct(pct);
    setLead(side);
    const text = rawToDisplayInput(raw, shape.decimals[i], mints[i]);
    setTexts((t) => (side === "a" ? [text, shape.sides === "both" ? "" : t[1]] : [shape.sides === "both" ? "" : t[0], text]));
  };
  const pickMax = () => {
    setNotice(null);
    setFieldError(null);
    setQuote(null);
    setPickedPct(null);
    setLead("max");
    void askQuote({ max: true }, ++quoteSeq.current);
  };

  const inputOf = (): MeteoraAddRequest["input"] | null => {
    if (quote == null) return null;
    if (lead === "max") return { max: true };
    if (lead === "a") return { side: "a", raw: quote.amountA };
    if (lead === "b") return { side: "b", raw: quote.amountB };
    return null;
  };

  const preparePlan = async (req: MeteoraAddRequest): Promise<MeteoraAddPlan | { error: MeteoraAddClientError | "check_failed" }> => {
    const res = await seam.fetchAdd(req);
    if (!res.ok) return { error: res.error };
    if (!("plan" in res)) return { error: "invalid_answer" };
    return checkMeteoraAddPlan(res.plan, req, mints) ? res.plan : { error: "check_failed" };
  };

  const start = async () => {
    const input = inputOf();
    const req = input ? requestFor("plan", input) : null;
    if (req == null) return;
    setNotice(null);
    setPhase({ kind: "preparing" });
    const result = await preparePlan(req);
    if (cancelled.current) return;
    if ("error" in result) { setNotice(noticeFor(result.error)); setPhase({ kind: "amount" }); return; }
    setRequest(req);
    setPlan(result);
    setPhase({ kind: "review" });
  };

  const refresh = async (): Promise<boolean> => {
    if (request == null) { setPhase({ kind: "amount" }); return false; }
    setPhase({ kind: "refreshing" });
    const fresh = await preparePlan(request);
    if (cancelled.current) return false;
    if ("error" in fresh) { setPlan(null); setNotice(noticeFor(fresh.error)); setPhase({ kind: "amount" }); return false; }
    setPlan(fresh);
    setPhase({ kind: "review" });
    return true;
  };

  const waitForChain = async (sig: string): Promise<"confirmed" | "failed" | "pending"> => {
    const startedAt = Date.now();
    while (!cancelled.current && Date.now() - startedAt < CONFIRMATION_DEADLINE_MS) {
      const r = await seam.confirm(sig);
      if (r.ok && r.state === "confirmed") return "confirmed";
      if (r.ok && (r.state === "failed" || r.state === "expired")) return "failed";
      await new Promise((res) => setTimeout(res, CONFIRMATION_POLL_INTERVAL_MS));
    }
    return "pending";
  };

  const approve = async () => {
    if (plan == null || request == null || demo) return;
    // An aged plan is renewed first, and shown: the user approves what they see.
    if (Date.now() > Date.parse(plan.expiresAt)) { await refresh(); return; }
    setPhase({ kind: "awaiting" });
    const outcome = await seam.send(plan.transactions[0]);
    if (cancelled.current) return;
    if (outcome.kind !== "submitted") { setPhase({ kind: outcome.kind === "declined" ? "declined" : "send_failed" }); return; }
    setSignature(outcome.signature);
    onProgress?.("sent");
    setPhase({ kind: "confirming" });
    const landed = await waitForChain(outcome.signature);
    if (cancelled.current) return;
    if (landed === "pending") { setPhase({ kind: "pending" }); return; }
    if (landed === "failed") { setPhase({ kind: "chain_failed" }); return; }
    onProgress?.("landed");
    setPhase({ kind: "done" });
  };

  const inStep = phase.kind !== "amount" && phase.kind !== "preparing";
  const busy = phase.kind === "awaiting" || phase.kind === "confirming" || phase.kind === "refreshing";
  const ended = phase.kind === "done" || phase.kind === "chain_failed" || phase.kind === "pending";
  const back = phase.kind === "review" || phase.kind === "declined" || phase.kind === "send_failed" ? () => { setPhase({ kind: "amount" }); setPlan(null); setSignature(null); } : null;
  const pair = row.symbol;
  const title = phase.kind === "done" ? METEORA_ADD_DONE_TITLE : phase.kind === "declined" ? METEORA_ADD_DECLINED_TITLE
    : phase.kind === "send_failed" ? METEORA_ADD_NOT_SENT_TITLE : inStep ? METEORA_ADD_REVIEW_TITLE : meteoraAddTitle(pair);
  const stepLabel = phase.kind === "awaiting" ? meteoraAwaitingWallet(1, 1) : phase.kind === "confirming" ? METEORA_CONFIRMING : phase.kind === "refreshing" ? METEORA_PREPARING : null;

  // What goes in, per token — the simulation's figures, with the dollar value under them when priced.
  const spendCards = (p: MeteoraAddPlan) => p.spend.map((s, i) => {
    const tokens = Number(s.raw) / 10 ** s.decimals;
    const symbol = s.mint === mints[0] ? sym(0) : sym(1);
    return { key: `${i}-${s.mint}`, mint: s.mint, symbol, zero: s.raw === "0", amount: `${fmt(tokens)} ${symbol}`, usd: s.priceUsd != null ? usdCents(tokens * s.priceUsd) : null };
  }).filter((c) => !c.zero);
  const feeText = (p: MeteoraAddPlan) => `${formatSolFromLamports(p.networkFeeLamports) ?? "—"} SOL`;
  const feeUsd = (p: MeteoraAddPlan) => (p.solPriceUsd != null ? formatFeeUsd((Number(p.networkFeeLamports) / 1e9) * p.solPriceUsd) : null);

  const takes = (i: 0 | 1) => shape == null || shape.sides === "both" || (shape.sides === "a_only" ? i === 0 : i === 1);
  const oneSideSymbol = shape?.sides === "a_only" ? sym(0) : shape?.sides === "b_only" ? sym(1) : null;
  const preparing = phase.kind === "preparing";
  // AMENDED 2026-12-15 (the owner, as Orca): nothing can go in — the banner saying which token is missing is DERIVED
  // from the Max quote, so no click (Max, 25%…) can clear it. Fields and buttons stay, disabled (disable, don't hide).
  const nothingSpare = shape != null && shape.maxA === "0" && shape.maxB === "0";
  const nothingSpareNotice = (() => {
    if (!nothingSpare || shape == null) return null;
    const missing: 0 | 1 = shape.sides === "a_only" ? 0 : shape.sides === "b_only" ? 1 : BigInt(limits.b) === 0n ? 1 : 0;
    return meteoraAddNothingSpare(sym(missing), shape.sides === "both" ? "both" : "one", sym(missing === 0 ? 1 : 0));
  })();
  const shownNotice = notice ?? nothingSpareNotice;
  const ready = quote != null && !quoting && phase.kind === "amount" && fieldError == null && !nothingSpare;
  const valueUsd = useMemo(() => {
    if (quote == null) return null;
    const price = (i: 0 | 1) => { const p = walletPositions.find((w) => (mints[i] === WSOL_MINT ? w.type === "native" : w.mint === mints[i]))?.priceUsd; return typeof p === "number" && p > 0 ? p : null; };
    const pa = price(0), pb = price(1);
    if ((quote.amountA !== "0" && pa == null) || (quote.amountB !== "0" && pb == null)) return null;
    return (Number(quote.amountA) / 10 ** quote.tokenA.decimals) * (pa ?? 0) + (Number(quote.amountB) / 10 ** quote.tokenB.decimals) * (pb ?? 0);
  }, [quote, walletPositions]); // eslint-disable-line react-hooks/exhaustive-deps

  const field = (i: 0 | 1) => {
    const id = i === 0 ? fieldA : fieldB;
    // Before the first answer: the token's decimals from the wallet's own row (SOL: 9), so "Available" is right at once.
    const decimals = shape?.decimals[i] ?? (mints[i] === WSOL_MINT ? 9 : walletPositions.find((w) => w.mint === mints[i] && typeof w.decimals === "number")?.decimals ?? 9);
    const available = rawToInput(i === 0 ? limits.a : limits.b, decimals);
    const disabled = shape == null || preparing || !takes(i) || nothingSpare;
    // AMENDED 2026-12-15 (the owner, as Orca): outside the range, the reason is a TOOLTIP on the greyed field of the
    // token that cannot go in (hover, or keyboard focus on it), not a paragraph on the screen.
    const notTaken = shape != null && !takes(i) && oneSideSymbol != null;
    const tipId = `${id}-why`;
    return (
      <div className="goal-field lend-amount lend-amount--quick">
        <div className="lend-amount__top">
          <label className="goal-field__label" htmlFor={id}>{sym(i)}</label>
          {takes(i)
            ? <span className="goal-field__helper" title={METEORA_ADD_SPARE_TOOLTIP}>{meteoraAddAvailable(fmt(Number(available)), sym(i))}</span>
            : <span className="goal-field__helper">{ORCA_ADD_FIELD_NOT_TAKEN}</span>}
        </div>
        <div className={`lend-amount__control${notTaken ? " swap-confirm__approve-wrap lp-add__not-taken" : ""}`}
          {...(notTaken ? { tabIndex: 0, "aria-describedby": tipId } : {})}>
          {notTaken && <span className="swap-confirm__approve-tip swap-confirm__approve-tip--start" role="tooltip" id={tipId}>{meteoraAddOneSide(oneSideSymbol!)}</span>}
          <input id={id} type="text" inputMode="decimal" autoComplete="off" placeholder="0" className="goal-input lend-amount__input"
            value={takes(i) ? texts[i] : ""} disabled={disabled} aria-describedby={noteId} aria-invalid={fieldError ? true : undefined}
            onChange={(e) => type(i, e.target.value)} />
          {/* 25% / 50% / 75% / Max inside each field, as on Withdraw (2026-12-12). Each fills BOTH fields: a share of the
              most you can spare, or all of it. AMENDED 2026-12-15 (disable, don't hide): on a token the range does not
              take right now they stay, disabled with the field. */}
          <span className="lend-amount__quick" role="group" aria-label="Quick amounts">
            {METEORA_ADD_PERCENT_CHOICES.map((c) => (
              <button key={c.pct} type="button" className="lend-amount__max" aria-pressed={takes(i) && pickedPct === c.pct && lead === (i === 0 ? "a" : "b")} disabled={disabled}
                aria-label={`Add ${c.label} of what you can spare`} onClick={() => pickPct(i, c.pct)}>{c.label}</button>
            ))}
            <button type="button" className="lend-amount__max" aria-pressed={takes(i) && lead === "max"} disabled={disabled} onClick={pickMax}
              aria-label={`Add the most you can spare to ${pair}`}>{LEND_MAX_LABEL}</button>
          </span>
        </div>
      </div>
    );
  };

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
              <section className="review-modal__section" aria-label="Add">
                <p className="modal__intro">{meteoraAddDescription(pair)}</p>
                {/* AMENDED 2026-12-15 (the owner, as Orca): every banner — "No … to spare", "The price moved" and the other
                    refusals — sits right under the description, not under the fields. The out-of-range reason is a
                    tooltip on the greyed field (above), no longer a paragraph here. */}
                {shownNotice && <InfoBanner title={shownNotice.heading} description={shownNotice.body} />}
              </section>
              {/* The fields and their one-line note, close together (2026-12-12). With a banner and nothing to say, the note steps aside. */}
              <section className="review-modal__section meteora-add__amounts" aria-label="Amounts">
                {field(0)}
                {field(1)}
                {(fieldError || valueUsd != null || !shownNotice) && (
                  <div id={noteId} className="lend-amount__note" aria-live="polite">
                    {fieldError ? <p className="goal-field__error">{fieldError}</p>
                      : valueUsd != null ? <p className="goal-field__helper lend-amount__total">{meteoraAddTotal(usdCents(valueUsd))}</p>
                      : <p className="goal-field__helper">{" "}</p>}
                  </div>
                )}
              </section>
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={preparing}>Cancel</button>
              {/* AMENDED 2026-12-15 (the owner, as Orca): while the other amount is being updated, Add shows its loading
                  state (the same spinner as preparing) instead of looking disabled. */}
              {preparing || quoting ? (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span className="cta-hold__label" aria-hidden="true">{METEORA_ADD_LABEL}</span>
                  <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  <span role="status" aria-live="polite" className="sr-only">{preparing ? METEORA_PREPARING : METEORA_ADD_QUOTING}</span>
                </button>
              ) : ready ? (
                <button type="button" className="review-modal__primary-action" onClick={() => { void start(); }}><span>{METEORA_ADD_LABEL}</span></button>
              ) : (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>{METEORA_ADD_LABEL}</span></button>
              )}
            </div>
          </>
        ) : plan && (phase.kind === "review" || busy) ? (
          <>
            <section className="review-modal__section swap-confirm" aria-label={METEORA_ADD_REVIEW_TITLE}>
              <dl className="review-modal__metrics swap-confirm__terms">
                {spendCards(plan).map((c) => (
                  <div key={c.key} className="review-modal__metric">
                    <dt className="review-modal__metric-label">{meteoraAddYouAdd(c.symbol)}</dt>
                    <dd className="review-modal__metric-value">{c.amount}{c.usd && <span className="swap-confirm__value-usd">{c.usd}</span>}</dd>
                  </div>
                ))}
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{METEORA_ADD_RANGE_LABEL}</dt>
                  <dd className="review-modal__metric-value">{METEORA_ADD_RANGE_VALUE}</dd>
                </div>
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{LEND_NETWORK_FEE_LABEL}</dt>
                  <dd className="review-modal__metric-value">{feeText(plan)}{feeUsd(plan) && <span className="swap-confirm__value-usd">{feeUsd(plan)}</span>}</dd>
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
          <>
            <section className="review-modal__section swap-confirm" aria-label={METEORA_ADD_DECLINED_TITLE}>
              <span className="swap-confirm__alert swap-confirm__alert--cross" aria-hidden="true"><ButtonIcon src={xCircleUrl} size={40} /></span>
              <p className="modal__intro">{WALLET_DECLINED_DESC}</p>
            </section>
            <ModalActionsFooter secondaryLabel="Close" onSecondary={onClose} primary={{ kind: "button", label: METEORA_ADD_REVIEW_TITLE, onClick: () => setPhase(plan ? { kind: "review" } : { kind: "amount" }) }} />
          </>
        ) : phase.kind === "send_failed" ? (
          <>
            <section className="review-modal__section swap-confirm" aria-label={METEORA_ADD_NOT_SENT_TITLE}>
              <span className="swap-confirm__alert swap-confirm__alert--warning" aria-hidden="true"><ButtonIcon src={alertCircleUrl} size={40} /></span>
              <p className="modal__intro">{METEORA_ADD_NOT_SENT_DESC}</p>
            </section>
            <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onClose} primary={{ kind: "button", label: LEND_RETRY_LABEL, onClick: () => { void refresh(); } }} />
          </>
        ) : phase.kind === "done" && plan ? (
          <>
            <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={METEORA_ADD_DONE_TITLE}>
              <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true"><ButtonIcon src={checkBadgeUrl} size={40} /></span>
              <div className="swap-confirm__settled-block">
                <p className="swap-confirm__settled-label">{METEORA_ADD_DONE_LABEL}</p>
                {spendCards(plan).map((c) => <p key={c.key} className="swap-confirm__settled-amount"><span>{c.amount}</span></p>)}
                <p className="swap-confirm__settled-swapped">{meteoraAddDoneBody(pair)}</p>
              </div>
            </section>
            <ModalActionsFooter
              secondary={signature
                ? { kind: "external-link", label: METEORA_VIEW_TRANSACTION, href: solscan(signature), newTab: true, ariaLabel: `${METEORA_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
                : { kind: "button", label: "Close", onClick: onClose }}
              primary={{ kind: "button", label: "Done", onClick: onClose }}
            />
          </>
        ) : (
          <>
            <section className="review-modal__section swap-confirm" aria-label={METEORA_ADD_REVIEW_TITLE}>
              <span className={`swap-confirm__alert swap-confirm__alert--${phase.kind === "pending" ? "clock" : "cross"}`} aria-hidden="true">
                <ButtonIcon src={phase.kind === "pending" ? clockUrl : xCircleUrl} size={40} />
              </span>
              <p className="modal__intro">{phase.kind === "pending" ? METEORA_STILL_CONFIRMING : METEORA_ADD_CHAIN_FAILED}</p>
              {signature && <p className="swap-confirm__transaction"><a href={solscan(signature)} target="_blank" rel="noopener noreferrer">{METEORA_VIEW_TRANSACTION}</a></p>}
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
