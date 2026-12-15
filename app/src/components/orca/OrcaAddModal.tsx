/**
 * OrcaAddModal — Add to an Orca Whirlpool position the wallet already holds, from its Portfolio row (2026-12-15,
 * orcaExecutionDecision). Meteora Add's dialog, for Orca. The position's range is kept: one token's amount is typed
 * and the other FOLLOWS (our server's quote, from the pool's price and the range). Max = the most that fits both of
 * the wallet's SPARE amounts (USDC above the Safety Buffer, SOL less the 0.1 SOL fee reserve). When today's price is
 * outside the range, only one token can go in: the other field is greyed with the reason, and both this screen and
 * the review say that what is added earns no fees until the price returns.
 *
 *   1. THE AMOUNTS — two fields; typing in one fills the other; Add asks for the plan.
 *   2. REVIEW ADD — the plan our server built, checked here AGAIN before the wallet is asked (checkOrcaPlan): what goes
 *      in (the simulation's figures), the most it can take if the price moves, the range unchanged, the network fee.
 *      Approve → the wallet → the chain.
 *   3. THE ENDING — added (Solscan), declined (Close, or back to the review), not sent (Cancel, or Try Again), didn't
 *      go through, expired (Try Again), or still confirming.
 *
 * ONE transaction. The plan lives 25 seconds; Approve on an aged plan asks for a fresh one first and shows it. The
 * wallet signs and sends; WealthSmith never signs. Demo Mode: Approve is disabled. Each step is reported to the
 * host's analytics receiver (orcaEvents) — never an amount or an address.
 */
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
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
import { SwapFlowEventsContext } from "../swapExecution/swapFlowEvents";
import { useOrcaSeam } from "./orcaSeam";
import { orcaFmt, orcaNoticeKey, orcaSymbolOf, orcaUsdCents, type OrcaFlowPhase, type OrcaFlowRow } from "./OrcaWithdrawFlow";
import { formatSolFromLamports } from "../../suggestions/lendExecution/lendFlow";
import { formatFeeUsd } from "../swapExecution/swapConfirmPresentation";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS } from "../../suggestions/swapExecution/confirmationPolling";
import { ORCA_WSOL_MINT, type OrcaAddQuote, type OrcaAddRequest, type OrcaPlan } from "../../suggestions/orcaExecution/orcaContracts";
import { checkOrcaAddQuote, checkOrcaPlan, type OrcaClientError } from "../../suggestions/orcaExecution/orcaApi";
import { orcaAddSides } from "../../suggestions/orcaExecution/orcaAmounts";
import { orcaAddLimits } from "../../suggestions/orcaExecution/orcaRowAmounts";
import { orcaEventForTransition, type OrcaNotOfferedReason, type OrcaPhaseKind } from "../../suggestions/orcaExecution/orcaEvents";
import { parseTokenInput, rawToDisplayInput, rawToInput, sanitizeTokenInput } from "../../suggestions/meteoraExecution/meteoraAddApi";
import {
  HUBBLE_EXPIRED, LEND_CANCEL_LABEL, LEND_MAX_LABEL, LEND_NETWORK_FEE_LABEL, LEND_RETRY_LABEL, METEORA_ADD_CHAIN_FAILED, METEORA_ADD_DECLINED_TITLE,
  METEORA_ADD_DONE_LABEL, METEORA_ADD_DONE_TITLE, METEORA_ADD_NOT_SENT_DESC, METEORA_ADD_NOT_SENT_TITLE, METEORA_ADD_PERCENT_CHOICES, METEORA_ADD_QUOTING,
  METEORA_ADD_RANGE_LABEL, METEORA_ADD_RANGE_VALUE, METEORA_ADD_REVIEW_TITLE, METEORA_ADD_SPARE_TOOLTIP, METEORA_CONFIRMING, METEORA_DEMO_APPROVE_DISABLED,
  METEORA_PREPARING, METEORA_STILL_CONFIRMING, METEORA_VIEW_TRANSACTION, ORCA_ADD_CAP_LABEL, ORCA_ADD_FIELD_NOT_TAKEN, ORCA_ADD_LABEL, ORCA_ADD_NO_WALLET,
  ORCA_ADD_OUT_OF_RANGE_NOTE, ORCA_PLAN_NOTICE, SWAP_CONFIRM_BACK_LABEL, WALLET_DECLINED_DESC, meteoraAddAvailable, meteoraAddNoneSpare, meteoraAddNothingSpare,
  meteoraAddOneSide, meteoraAddOverLimit, meteoraAddTotal, meteoraAddYouAdd, meteoraAwaitingWallet, orcaAddDescription, orcaAddDoneBody, orcaAddTitle,
} from "../../state/approvedCopy";

const QUOTE_DEBOUNCE_MS = 450;
const solscan = (signature: string) => `https://solscan.io/tx/${signature}`;

type Notice = { heading: string; body: string };
const noticeFor = (error: OrcaClientError | "check_failed"): Notice | null => (error === "aborted" ? null : ORCA_PLAN_NOTICE.add[orcaNoticeKey(error)]);

interface Props {
  /** An Orca row with its own position (orcaPosition) and its two tokens, in the pool's order. */
  row: WalletPosition & OrcaFlowRow;
  /** The wallet's liquid rows — what it can spare is read from them. */
  walletPositions: readonly WalletPosition[];
  /** The wallet's USDC above the Safety Buffer (raw); null = not known → no USDC is spare. */
  aboveBufferRaw: string | null;
  onClose: () => void;
  onProgress?: (progress: SwapProgress) => void;
  demo?: boolean;
}

export default function OrcaAddModal({ row, walletPositions, aboveBufferRaw, onClose, onProgress, demo = false }: Props) {
  useScrollLock();
  const seam = useOrcaSeam();
  const emit = useContext(SwapFlowEventsContext);
  const titleId = useId();
  const fieldA = useId();
  const fieldB = useId();
  const noteId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  useEffect(() => { closeRef.current?.focus(); }, []);

  const identity = row.orcaPosition;
  const mints = [identity.tokenA.mint, identity.tokenB.mint] as const;
  const decimals = [identity.tokenA.decimals, identity.tokenB.decimals] as const;
  const sym = (i: 0 | 1) => orcaSymbolOf(row, mints[i]);
  const limits = useMemo(() => orcaAddLimits(mints, walletPositions, aboveBufferRaw), [mints[0], mints[1], walletPositions, aboveBufferRaw]); // eslint-disable-line react-hooks/exhaustive-deps

  const [phase, setPhase] = useState<OrcaFlowPhase>({ kind: "amount" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [texts, setTexts] = useState<[string, string]>(["", ""]);
  /** Which field leads (the other follows), or Max. */
  const [lead, setLead] = useState<"a" | "b" | "max" | null>(null);
  const [quote, setQuote] = useState<OrcaAddQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  /** From the first quote (Max): which tokens the range takes now, and the most of each that can go in. */
  const [shape, setShape] = useState<{ sides: OrcaAddQuote["sides"]; maxA: string; maxB: string } | null>(null);
  /** The quick amount last picked (25 / 50 / 75), or null — Max is `lead === "max"`. */
  const [pickedPct, setPickedPct] = useState<number | null>(null);
  const [plan, setPlan] = useState<OrcaPlan | null>(null);
  const [request, setRequest] = useState<OrcaAddRequest | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const quoteSeq = useRef(0);

  // ANALYTICS — each phase change reports itself (orcaEventForTransition); nothing else is ever sent.
  const previous = useRef<OrcaPhaseKind>("amount");
  const notOffered = useRef<OrcaNotOfferedReason | null>(null);
  const opened = useRef(false);
  const readyReported = useRef(false);
  const approvedAt = useRef<number | null>(null);
  useEffect(() => {
    const prev = previous.current;
    previous.current = phase.kind;
    const event = orcaEventForTransition(prev, phase.kind, {
      action: "add", notOffered: notOffered.current, sinceApprovalMs: approvedAt.current == null ? null : Date.now() - approvedAt.current,
      alreadyOpened: opened.current, alreadyReady: readyReported.current,
    });
    if (phase.kind === "preparing") opened.current = true;
    if (phase.kind === "review" && (prev === "preparing" || prev === "refreshing")) readyReported.current = true;
    notOffered.current = null;
    if (event && emit) emit(event);
  }, [phase.kind, emit]);
  /** No plan was offered: back to the amounts, with why. */
  const refuse = (error: OrcaClientError | "check_failed") => {
    notOffered.current = error;
    setPlan(null);
    setNotice(noticeFor(error));
    setPhase({ kind: "amount" });
  };

  const requestFor = (mode: "quote" | "plan", input: OrcaAddRequest["input"]): OrcaAddRequest | null =>
    seam.walletPublicKey == null ? null : { actionId: `orca-add:${identity.position}`, walletPublicKey: seam.walletPublicKey, position: identity.position, action: "add", mode, input, limits };

  // On open — and AGAIN whenever what the wallet can spare changes (the wallet re-read) — the Max quote says which
  // tokens the range takes now and the most that can go in. Amounts typed against the old figures are cleared.
  useEffect(() => {
    setQuote(null);
    setTexts(["", ""]);
    setLead(null);
    setPickedPct(null);
    setFieldError(null);
    setNotice(null);
    const req = requestFor("quote", { max: true });
    if (req == null) { setNotice(ORCA_ADD_NO_WALLET); return; }
    void seam.fetchAdd(req).then((res) => {
      if (cancelled.current) return;
      if (!res.ok || !("quote" in res)) { if (!res.ok) setNotice(noticeFor(res.error)); return; }
      if (!checkOrcaAddQuote(res.quote, req, identity)) { setNotice(noticeFor("check_failed")); return; }
      setShape({ sides: res.quote.sides, maxA: res.quote.amountA, maxB: res.quote.amountB });
    });
  }, [limits.a, limits.b]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Ask for the amounts: what was typed in one field (or Max) → both. */
  const askQuote = async (input: OrcaAddRequest["input"], seq: number) => {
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
        // Which side ran over: the server names it; else the typed one when it is above its own limit, else the other.
        const typedOver = BigInt(input.raw) > BigInt(input.side === "a" ? limits.a : limits.b);
        const side = res.side ?? (typedOver ? input.side : input.side === "a" ? "b" : "a");
        setFieldError(meteoraAddOverLimit(sym(side === "a" ? 0 : 1)));
      } else setNotice(noticeFor(res.error));
      return;
    }
    if (!checkOrcaAddQuote(res.quote, req, identity)) { setQuote(null); setNotice(noticeFor("check_failed")); return; }
    setQuote(res.quote);
    setTexts((t) => ("max" in input
      ? [rawToDisplayInput(res.quote.amountA, decimals[0], mints[0]), rawToDisplayInput(res.quote.amountB, decimals[1], mints[1])]
      : input.side === "a" ? [t[0], rawToDisplayInput(res.quote.amountB, decimals[1], mints[1])] : [rawToDisplayInput(res.quote.amountA, decimals[0], mints[0]), t[1]]));
  };

  // Typing in one field: after a pause, the other follows.
  useEffect(() => {
    if (lead !== "a" && lead !== "b" || shape == null) return;
    const i = lead === "a" ? 0 : 1;
    const raw = parseTokenInput(texts[i], decimals[i]);
    const seq = ++quoteSeq.current;
    if (raw == null) { setQuote(null); setQuoting(false); return; }
    // "Updating amount" from the first keystroke, through the pause, until the answer is in.
    setQuoting(true);
    const timer = setTimeout(() => { void askQuote({ side: lead, raw: raw.toString() }, seq); }, QUOTE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [lead, lead === "a" ? texts[0] : lead === "b" ? texts[1] : "", shape]); // eslint-disable-line react-hooks/exhaustive-deps

  const type = (i: 0 | 1, value: string) => {
    if (shape == null) return;
    const clean = sanitizeTokenInput(value, decimals[i]);
    setNotice(null);
    setFieldError(null);
    setQuote(null);
    setLead(i === 0 ? "a" : "b");
    setPickedPct(null);
    setTexts((t) => (i === 0 ? [clean, shape.sides === "both" ? "" : t[1]] : [shape.sides === "both" ? "" : t[0], clean]));
  };
  // 25% / 50% / 75%: that share of Max (the most you can spare) in THIS field's token; the other field follows.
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
    const text = rawToDisplayInput(raw, decimals[i], mints[i]);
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

  const inputOf = (): OrcaAddRequest["input"] | null => {
    if (quote == null) return null;
    if (lead === "max") return { max: true };
    if (lead === "a") return { side: "a", raw: quote.amountA };
    if (lead === "b") return { side: "b", raw: quote.amountB };
    return null;
  };

  /** Ask our server for the plan, and check it here before anything else happens. */
  const preparePlan = async (req: OrcaAddRequest): Promise<OrcaPlan | { error: OrcaClientError | "check_failed" }> => {
    const res = await seam.fetchAdd(req);
    if (!res.ok) return { error: res.error };
    if (!("plan" in res)) return { error: "invalid_answer" };
    return checkOrcaPlan(res.plan, req, identity) ? res.plan : { error: "check_failed" };
  };

  const start = async () => {
    const input = inputOf();
    const req = input ? requestFor("plan", input) : null;
    if (req == null) return;
    setNotice(null);
    setPhase({ kind: "preparing" });
    const result = await preparePlan(req);
    if (cancelled.current) return;
    if ("error" in result) { refuse(result.error); return; }
    setRequest(req);
    setPlan(result);
    setPhase({ kind: "review" });
  };

  /** A fresh plan for the same request, shown before anything is sent (an aged plan, Try Again). */
  const refresh = async (): Promise<boolean> => {
    if (request == null) { setPhase({ kind: "amount" }); return false; }
    setPhase({ kind: "refreshing" });
    const fresh = await preparePlan(request);
    if (cancelled.current) return false;
    if ("error" in fresh) { refuse(fresh.error); return false; }
    setPlan(fresh);
    setSignature(null);
    setPhase({ kind: "review" });
    return true;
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
    // An aged plan is renewed first, and shown: the user approves what they see.
    if (Date.now() > Date.parse(plan.expiresAt)) { await refresh(); return; }
    approvedAt.current = Date.now();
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
    if (landed === "expired") { setPhase({ kind: "expired" }); return; }
    onProgress?.("landed");
    setPhase({ kind: "done" });
  };

  const inStep = phase.kind !== "amount" && phase.kind !== "preparing";
  const busy = phase.kind === "awaiting" || phase.kind === "confirming" || phase.kind === "refreshing";
  const ended = phase.kind === "done" || phase.kind === "chain_failed" || phase.kind === "pending";
  const back = phase.kind === "review" || phase.kind === "declined" || phase.kind === "send_failed" || phase.kind === "expired"
    ? () => { setPhase({ kind: "amount" }); setPlan(null); setSignature(null); } : null;
  const pair = row.symbol;
  const title = phase.kind === "done" ? METEORA_ADD_DONE_TITLE : phase.kind === "declined" ? METEORA_ADD_DECLINED_TITLE
    : phase.kind === "send_failed" ? METEORA_ADD_NOT_SENT_TITLE : inStep ? METEORA_ADD_REVIEW_TITLE : orcaAddTitle(pair);
  const stepLabel = phase.kind === "awaiting" ? meteoraAwaitingWallet(1, 1) : phase.kind === "confirming" ? METEORA_CONFIRMING : phase.kind === "refreshing" ? METEORA_PREPARING : null;
  const preparing = phase.kind === "preparing";

  // What goes in, per token — the simulation's figures, with the dollar value under them when priced.
  const spendCards = (p: OrcaPlan) => p.spend.filter((s) => s.raw !== "0").map((s, i) => {
    const tokens = Number(s.raw) / 10 ** s.decimals;
    const symbol = orcaSymbolOf(row, s.mint);
    const price = s.priceUsd ?? (s.mint === ORCA_WSOL_MINT ? p.solPriceUsd : null);
    return { key: `${i}-${s.mint}`, symbol, amount: `${orcaFmt(tokens)} ${symbol}`, usd: price != null ? orcaUsdCents(tokens * price) : null };
  });
  /** The most the transaction can take (its caps), when that is more than what the review shows going in. */
  const capText = (p: OrcaPlan): string | null => {
    const q = p.quote;
    if (q == null) return null;
    const spent = (mint: string) => BigInt(p.spend.find((s) => s.mint === mint)?.raw ?? "0");
    if (BigInt(q.maxA) <= spent(mints[0]) && BigInt(q.maxB) <= spent(mints[1])) return null;
    const parts = ([[q.maxA, 0], [q.maxB, 1]] as const).filter(([raw]) => raw !== "0").map(([raw, i]) => `${orcaFmt(Number(raw) / 10 ** decimals[i])} ${sym(i)}`);
    return parts.length > 0 ? parts.join(" + ") : null;
  };
  const feeText = (p: OrcaPlan) => `${formatSolFromLamports(p.networkFeeLamports) ?? "—"} SOL`;
  const feeUsd = (p: OrcaPlan) => (p.solPriceUsd != null ? formatFeeUsd((Number(p.networkFeeLamports) / 1e9) * p.solPriceUsd) : null);

  // Which tokens the range takes: the server's answer once it is in; until then, the row's own reading.
  const sides = shape?.sides ?? orcaAddSides(identity.range);
  const takes = (i: 0 | 1) => sides === "both" || (sides === "a_only" ? i === 0 : i === 1);
  const oneSideSymbol = sides === "a_only" ? sym(0) : sides === "b_only" ? sym(1) : null;
  // Nothing can go in (2026-12-15, fixed): the banner saying which token is missing is DERIVED from the Max quote, so
  // no click can clear it — it was a notice that 25% / Max then wiped. Fields and buttons stay, disabled (disable,
  // don't hide), since nothing they could ask for would go in.
  const nothingSpare = shape != null && shape.maxA === "0" && shape.maxB === "0";
  const nothingSpareNotice = (() => {
    if (!nothingSpare || shape == null) return null;
    const missing: 0 | 1 = shape.sides === "a_only" ? 0 : shape.sides === "b_only" ? 1 : BigInt(limits.b) === 0n ? 1 : 0;
    return meteoraAddNothingSpare(sym(missing), shape.sides === "both" ? "both" : "one", sym(missing === 0 ? 1 : 0));
  })();
  const shownNotice = notice ?? nothingSpareNotice;
  const ready = quote != null && !quoting && phase.kind === "amount" && fieldError == null && BigInt(quote.liquidity) > 0n;
  const valueUsd = useMemo(() => {
    if (quote == null) return null;
    const price = (i: 0 | 1) => { const p = walletPositions.find((w) => (mints[i] === ORCA_WSOL_MINT ? w.type === "native" : w.mint === mints[i]))?.priceUsd; return typeof p === "number" && p > 0 ? p : null; };
    const pa = price(0), pb = price(1);
    if ((quote.amountA !== "0" && pa == null) || (quote.amountB !== "0" && pb == null)) return null;
    return (Number(quote.amountA) / 10 ** decimals[0]) * (pa ?? 0) + (Number(quote.amountB) / 10 ** decimals[1]) * (pb ?? 0);
  }, [quote, walletPositions]); // eslint-disable-line react-hooks/exhaustive-deps

  const field = (i: 0 | 1) => {
    const id = i === 0 ? fieldA : fieldB;
    const available = rawToInput(i === 0 ? limits.a : limits.b, decimals[i]);
    // A token the range does not take right now: its field stays, greyed, with the reason in place of "Available".
    const disabled = shape == null || preparing || !takes(i) || nothingSpare;
    // AMENDED 2026-12-15 (the owner): out of range, the reason is a TOOLTIP on the greyed field (hover, or keyboard
    // focus on it), not a paragraph on the screen. The review still says it, as a banner.
    const notTaken = shape != null && !takes(i) && oneSideSymbol != null;
    const tipId = `${id}-why`;
    return (
      <div className="goal-field lend-amount lend-amount--quick">
        <div className="lend-amount__top">
          <label className="goal-field__label" htmlFor={id}>{sym(i)}</label>
          {takes(i)
            ? <span className="goal-field__helper" title={METEORA_ADD_SPARE_TOOLTIP}>{meteoraAddAvailable(orcaFmt(Number(available)), sym(i))}</span>
            : <span className="goal-field__helper">{ORCA_ADD_FIELD_NOT_TAKEN}</span>}
        </div>
        <div className={`lend-amount__control${notTaken ? " swap-confirm__approve-wrap lp-add__not-taken" : ""}`}
          {...(notTaken ? { tabIndex: 0, "aria-describedby": tipId } : {})}>
          {notTaken && <span className="swap-confirm__approve-tip swap-confirm__approve-tip--start" role="tooltip" id={tipId}>{meteoraAddOneSide(oneSideSymbol!)} {ORCA_ADD_OUT_OF_RANGE_NOTE.body}</span>}
          <input id={id} type="text" inputMode="decimal" autoComplete="off" placeholder="0" className="goal-input lend-amount__input"
            value={takes(i) ? texts[i] : ""} disabled={disabled} aria-describedby={noteId} aria-invalid={fieldError ? true : undefined}
            onChange={(e) => type(i, e.target.value)} />
          {/* 25% / 50% / 75% / Max inside each field, as on Meteora Add. Disable, don't hide: on a token the range
              does not take right now they stay, disabled with the field (the reason is above it). */}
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
                <p className="modal__intro">{orcaAddDescription(pair)}</p>
                {/* 2026-12-15 (the owner): every banner — "No … to spare", "The price moved" and the other refusals —
                    sits right under the description, not under the fields. */}
                {shownNotice && <InfoBanner title={shownNotice.heading} description={shownNotice.body} />}
              </section>
              <section className="review-modal__section meteora-add__amounts" aria-label="Amounts">
                {field(0)}
                {field(1)}
                {(fieldError || valueUsd != null || !shownNotice) && (
                  <div id={noteId} className="lend-amount__note" aria-live="polite">
                    {fieldError ? <p className="goal-field__error">{fieldError}</p>
                      : valueUsd != null ? <p className="goal-field__helper lend-amount__total">{meteoraAddTotal(orcaUsdCents(valueUsd))}</p>
                      : <p className="goal-field__helper">{" "}</p>}
                  </div>
                )}
              </section>
            </div>
            <div className="review-modal__footer review-modal__footer--actions">
              <button type="button" className="review-modal__tertiary-action" onClick={onClose} disabled={preparing}>Cancel</button>
              {/* AMENDED 2026-12-15 (the owner): while the other amount is being updated, Add shows its loading state
                  (the same spinner as preparing) instead of looking disabled. */}
              {preparing || quoting ? (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--busy cta-hold" aria-disabled="true" onClick={(e) => e.preventDefault()}>
                  <span className="cta-hold__label" aria-hidden="true">{ORCA_ADD_LABEL}</span>
                  <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
                  <span role="status" aria-live="polite" className="sr-only">{preparing ? METEORA_PREPARING : METEORA_ADD_QUOTING}</span>
                </button>
              ) : ready ? (
                <button type="button" className="review-modal__primary-action" onClick={() => { void start(); }}><span>{ORCA_ADD_LABEL}</span></button>
              ) : (
                <button type="button" className="review-modal__primary-action review-modal__primary-action--disabled" aria-disabled="true" onClick={(e) => e.preventDefault()}><span>{ORCA_ADD_LABEL}</span></button>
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
                {capText(plan) && (
                  <div className="review-modal__metric">
                    <dt className="review-modal__metric-label">{ORCA_ADD_CAP_LABEL}</dt>
                    <dd className="review-modal__metric-value">{capText(plan)}</dd>
                  </div>
                )}
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{METEORA_ADD_RANGE_LABEL}</dt>
                  <dd className="review-modal__metric-value">{METEORA_ADD_RANGE_VALUE}</dd>
                </div>
                <div className="review-modal__metric">
                  <dt className="review-modal__metric-label">{LEND_NETWORK_FEE_LABEL}</dt>
                  <dd className="review-modal__metric-value">{feeText(plan)}{feeUsd(plan) && <span className="swap-confirm__value-usd">{feeUsd(plan)}</span>}</dd>
                </div>
              </dl>
              {/* Added outside the range: it earns nothing until the price returns — said again, where it is approved. */}
              {plan.range !== "in" && <InfoBanner title={ORCA_ADD_OUT_OF_RANGE_NOTE.heading} description={ORCA_ADD_OUT_OF_RANGE_NOTE.body} />}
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
        ) : phase.kind === "send_failed" || phase.kind === "expired" ? (
          <>
            <section className="review-modal__section swap-confirm" aria-label={phase.kind === "send_failed" ? METEORA_ADD_NOT_SENT_TITLE : METEORA_ADD_REVIEW_TITLE}>
              <span className={`swap-confirm__alert swap-confirm__alert--${phase.kind === "expired" ? "clock" : "warning"}`} aria-hidden="true">
                <ButtonIcon src={phase.kind === "expired" ? clockUrl : alertCircleUrl} size={40} />
              </span>
              <p className="modal__intro">{phase.kind === "expired" ? HUBBLE_EXPIRED : METEORA_ADD_NOT_SENT_DESC}</p>
              {phase.kind === "expired" && signature && <p className="swap-confirm__transaction"><a href={solscan(signature)} target="_blank" rel="noopener noreferrer">{METEORA_VIEW_TRANSACTION}</a></p>}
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
                <p className="swap-confirm__settled-swapped">{orcaAddDoneBody(pair)}</p>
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
