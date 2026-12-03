/**
 * TokenCleanupFlowSection — the confirm step of a burn (tokens we do not count) or of closing accounts a sale emptied.
 * The counterpart of StakeFlowSection: same phases, same sheet layout and classes, same rules.
 *
 * WHAT IT NEVER DOES: build, alter or re-sign a transaction. It asks for a plan, checks it on its own bytes
 * (resolveTokenCleanupPlan), and hands that exact transaction to the wallet once, on an explicit Approve. At the
 * press a fresh plan is prepared (a transaction lives about half a minute, and signing on a Ledger takes time); it is
 * signed in place of the shown one only if it states exactly the same figures.
 *
 * DEMO MODE never calls the server: it shows the figures a burn of these tokens would state (each account's typical
 * rent, a typical fee), and Approve is visibly unavailable — as in every other confirm step.
 */
import { useContext, useEffect, useReducer, useRef, useState } from "react";
import fallbackTokenUrl from "../../../../assets/icons/fallback/fallback-token.svg";
import { resolveTokenIcon } from "../../state/iconRegistry";
import { TokenCleanupSeamContext } from "./tokenCleanupSeam";
import InfoPopover from "../InfoPopover";
import ButtonIcon from "../ButtonIcon";
import ModalActionsFooter from "../ModalActionsFooter";
import { useLendWallet } from "../lend/useLendWallet";
import { useWalletCleanupSubmitter } from "./useWalletCleanupSubmitter";
import { formatFeeUsd, solscanTransactionUrl } from "../swapExecution/swapConfirmPresentation";
import { formatSolFromLamports, lamportsToUsd } from "../../suggestions/lendExecution/lendFlow";
import { CONFIRMATION_DEADLINE_MS, CONFIRMATION_POLL_INTERVAL_MS, fetchConfirmationState } from "../../suggestions/swapExecution/confirmationPolling";
import { fetchTokenCleanupPlan, resolveTokenCleanupPlan, sameCleanupTerms, type TokenCleanupFailureKey } from "../../suggestions/tokenCleanup/tokenCleanupClient";
import type { TokenCleanupKind, TokenCleanupPlan } from "../../suggestions/tokenCleanup/tokenCleanupContracts";
import { TOKEN_CLEANUP_FLOW_INITIAL, cleanupOffersRetry, cleanupReachedChain, reduceTokenCleanupFlow, type TokenCleanupPhase } from "../../suggestions/tokenCleanup/tokenCleanupFlow";
import {
  CLEANUP_BACK_INFO, CLEANUP_BACK_INFO_LABEL, CLEANUP_BACK_LABEL, CLEANUP_TOKENS_LABEL, CLEANUP_COMPLETE_RECEIVED_LABEL, cleanupCompleteWhat,
  cleanupCompleteTitle, cleanupFailureCopy, cleanupSubpageTitle,
} from "../../suggestions/tokenCleanup/tokenCleanupCopy";
import {
  LEND_APPROVE_LABEL, LEND_AWAITING_WALLET, LEND_CANCEL_LABEL, LEND_CLOSE_LABEL, LEND_CONFIRMING, LEND_DONE_LABEL, LEND_NETWORK_FEE_LABEL,
  LEND_PREPARING, LEND_REFRESH_LABEL, LEND_RETRY_LABEL, LEND_VIEW_TRANSACTION, SWAP_CONFIRM_DEMO_DISABLED,
} from "../../state/approvedCopy";
import alertCircleUrl from "../../../../assets/icons/ui/alert-circle-solid.svg";
import clockUrl from "../../../../assets/icons/ui/clock-solid.svg";
import xCircleUrl from "../../../../assets/icons/ui/x-circle-solid.svg";
import checkBadgeUrl from "../../../../assets/icons/ui/check-badge-solid.svg";

/** A token this step acts on. Amount and decimals are shown in Demo Mode only; live, the plan's own figures are. */
export interface CleanupToken { mint: string; symbol: string; amountRaw?: string; decimals?: number; iconUrl?: string | null }

/** "2400000000000" at 6 decimals → "2,400,000": the token's own amount, no symbol. */
export function cleanupTokenAmountText(raw: string, decimals: number): string {
  if (!/^[0-9]+$/.test(raw)) return "—";
  const v = BigInt(raw);
  const scale = 10n ** BigInt(decimals);
  const whole = (v / scale).toLocaleString("en-US");
  const fraction = (v % scale).toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** How many tickers "You burn" names before the rest become a grey "+N" chip. */
const NAMED_TOKENS = 3;

function CleanupTokenIcon({ url }: { url: string | null | undefined }) {
  const [failed, setFailed] = useState(false);
  return <img className="trim-row__icon" src={url && !failed ? url : fallbackTokenUrl} referrerPolicy="no-referrer" onError={() => setFailed(true)} alt="" width={24} height={24} />;
}

export type CleanupProgress = "sent" | "landed";
export interface CleanupStepHeader { title: string; back: "available" | "disabled" | "hidden" }

/**
 * A token account's usual rent, for the estimates before a plan states the exact figure (and Demo Mode's terms), and a
 * usual fee. Display only. Measured on mainnet 2026-12-03: a token account held 0.00148844 SOL (the older 0.00203928
 * figure no longer holds), so the estimate is ~0.0015 SOL per account (Ashot, 2026-12-03).
 */
export const DEMO_CLEANUP_RENT_LAMPORTS = 1_500_000n;
export const DEMO_CLEANUP_FEE_LAMPORTS = 5_220n;

export function demoPlan(kind: TokenCleanupKind, tokens: CleanupToken[], solPriceUsd: number | null): TokenCleanupPlan {
  const reclaim = DEMO_CLEANUP_RENT_LAMPORTS * BigInt(tokens.length);
  return {
    planId: "demo", actionId: "demo", unsignedTransaction: "",
    terms: {
      kind,
      accounts: tokens.map((t) => ({ address: t.mint, mint: t.mint, programId: "", amountRaw: kind === "burn" ? t.amountRaw ?? "0" : "0", decimals: t.decimals ?? 6, lamports: DEMO_CLEANUP_RENT_LAMPORTS.toString() })),
      reclaimLamports: reclaim.toString(),
      networkFeeLamports: DEMO_CLEANUP_FEE_LAMPORTS.toString(),
      solPriceUsd,
    },
    verification: { simulatedWalletDeltaLamports: (reclaim - DEMO_CLEANUP_FEE_LAMPORTS).toString(), checkedAt: "", methodologyVersion: "demo" },
    lastValidBlockHeight: 0, builtAt: "", expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  };
}

const MARK: Partial<Record<TokenCleanupFailureKey, string>> = { expired: clockUrl, confirm_timeout: clockUrl, not_landed: clockUrl, declined: xCircleUrl };

export interface TokenCleanupFlowSectionProps {
  kind: TokenCleanupKind;
  actionId: string;
  tokens: CleanupToken[];
  /** For the dollar figures in Demo Mode (live, the plan states its own). */
  solPriceUsd?: number | null;
  onBack: () => void;
  onClose: () => void;
  onProgress?: (progress: CleanupProgress) => void;
  onHeader?: (header: CleanupStepHeader) => void;
  demo?: boolean;
}

export default function TokenCleanupFlowSection(props: TokenCleanupFlowSectionProps) {
  const { kind, actionId, tokens, solPriceUsd = null, onBack, onClose, onProgress, onHeader, demo = false } = props;
  // A review surface (the walkthrough) provides a seam of pretend edges; the app provides none.
  const seam = useContext(TokenCleanupSeamContext);
  const walletPublicKey = useLendWallet(seam).publicKey;
  const walletSubmit = useWalletCleanupSubmitter();
  const submit = seam ? seam.submit : walletSubmit;
  const planFetcher = seam?.planFetcher ?? fetchTokenCleanupPlan;
  const confirmationFetcher = seam?.confirmationFetcher ?? fetchConfirmationState;
  const mints = tokens.map((t) => t.mint);
  const [state, dispatch] = useReducer(reduceTokenCleanupFlow, TOKEN_CLEANUP_FLOW_INITIAL);

  useEffect(() => { dispatch({ type: "prepare" }); }, []);

  // PREPARING → ask for a plan and run the app's own check on it. Demo Mode states the figures without asking.
  useEffect(() => {
    if (state.phase !== "preparing") return;
    if (demo) { dispatch({ type: "plan", resolution: { ok: true, plan: demoPlan(kind, tokens, solPriceUsd) } }); return; }
    if (walletPublicKey == null) { dispatch({ type: "plan", resolution: { ok: false, failure: "unavailable" } }); return; }
    const controller = new AbortController();
    let cancelled = false;
    void planFetcher({ actionId, kind, walletPublicKey, mints }, { signal: controller.signal }).then((result) => {
      if (cancelled) return;
      dispatch({ type: "plan", resolution: resolveTokenCleanupPlan(result, { kind, mints, walletPublicKey, nowMs: Date.now() }) });
    });
    return () => { cancelled = true; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  // READY → the plan expires on its own clock if it is not approved in time.
  useEffect(() => {
    if (demo || state.phase !== "ready" || state.plan == null) return;
    const timer = setTimeout(() => dispatch({ type: "expire" }), Math.max(0, Date.parse(state.plan.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [state.phase, state.plan, demo]);

  // APPROVE → the wallet is asked exactly once per plan.
  const sendingRef = useRef(false);
  const sentPlanRef = useRef<TokenCleanupPlan | null>(null);
  const onApprove = () => {
    if (demo || sendingRef.current || state.phase !== "ready" || state.plan == null || submit == null || walletPublicKey == null) return;
    if (!(Date.parse(state.plan.expiresAt) > Date.now())) { dispatch({ type: "expire" }); return; }
    sendingRef.current = true;
    const shown = state.plan;
    const wallet = walletPublicKey;
    dispatch({ type: "approve" });
    void (async () => {
      let toSend = shown;
      const fresh = resolveTokenCleanupPlan(await planFetcher({ actionId, kind, walletPublicKey: wallet, mints }), { kind, mints, walletPublicKey: wallet, nowMs: Date.now() });
      if (fresh.ok && !sameCleanupTerms(shown.terms, fresh.plan.terms)) {
        sendingRef.current = false;
        dispatch({ type: "replan", plan: fresh.plan });
        return;
      }
      if (fresh.ok) toSend = fresh.plan;
      sentPlanRef.current = toSend;
      const outcome = await submit(toSend);
      sendingRef.current = false;
      dispatch({ type: "submitted", outcome });
    })();
  };

  // CONFIRMING → watch the signature until the chain answers or the deadline passes.
  useEffect(() => {
    if (state.phase !== "confirming" || state.signature == null) return;
    const signature = state.signature;
    const startedAt = Date.now();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (stopped) return;
      const result = await confirmationFetcher(signature, { lastValidBlockHeight: sentPlanRef.current?.lastValidBlockHeight ?? null });
      if (stopped) return;
      if (result.ok && (result.state === "confirmed" || result.state === "failed" || result.state === "expired")) { dispatch({ type: "confirmation", state: result.state }); return; }
      if (Date.now() - startedAt >= CONFIRMATION_DEADLINE_MS) { dispatch({ type: "confirm_timeout" }); return; }
      timer = setTimeout(() => void tick(), CONFIRMATION_POLL_INTERVAL_MS);
    };
    void tick();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [state.phase, state.signature]);

  // Tell the host what happened, once per milestone: it reads the wallet again.
  const reportedRef = useRef<CleanupProgress | null>(null);
  useEffect(() => {
    if (state.phase === "confirmed" && reportedRef.current !== "landed") { reportedRef.current = "landed"; onProgress?.("landed"); }
    else if (cleanupReachedChain(state) && reportedRef.current == null) { reportedRef.current = "sent"; onProgress?.("sent"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.signature]);

  const count = state.plan ? new Set(state.plan.terms.accounts.map((a) => a.mint)).size : tokens.length;
  const title = state.phase === "failed" && state.failure ? cleanupFailureCopy(kind, state.failure).title
    : state.phase === "confirmed" ? cleanupCompleteTitle(kind)
    : cleanupSubpageTitle(kind, count);
  const back: CleanupStepHeader["back"] = state.phase === "awaiting_wallet" || state.phase === "confirming" ? "disabled"
    : state.phase === "confirmed" || cleanupReachedChain(state) ? "hidden" : "available";
  useEffect(() => { onHeader?.({ title, back }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [title, back]);

  return (
    <TokenCleanupConfirmSheet
      kind={kind}
      phase={state.phase === "idle" ? "preparing" : state.phase}
      tokens={tokens}
      plan={state.plan}
      failure={state.failure}
      signature={state.signature}
      onApprove={onApprove}
      onCancel={cleanupReachedChain(state) || state.phase === "failed" ? onClose : onBack}
      onRetry={() => dispatch({ type: "prepare" })}
      onDone={onClose}
      demo={demo}
    />
  );
}

/** Pure presentation: shows only what it is given, from a plan the app has already checked. */
export function TokenCleanupConfirmSheet(props: {
  kind: TokenCleanupKind;
  phase: TokenCleanupPhase;
  tokens: CleanupToken[];
  plan: TokenCleanupPlan | null;
  failure: TokenCleanupFailureKey | null;
  signature: string | null;
  onApprove: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onDone: () => void;
  demo: boolean;
  /**
   * Inside the review the step's title is in the modal's header. A review surface showing the sheet on its own sets
   * this false, and the sheet then carries its title itself — as SwapConfirmSheet does.
   */
  subpage?: boolean;
}) {
  const { kind, phase, tokens, plan, failure, signature, onApprove, onCancel, onRetry, onDone, demo, subpage = true } = props;
  const t = plan?.terms ?? null;
  const count = t ? new Set(t.accounts.map((a) => a.mint)).size : tokens.length;
  const label = cleanupSubpageTitle(kind, count);
  const explorer = signature ? solscanTransactionUrl(signature) : null;
  const usdUnder = (lamports: string | undefined): string | null => (t && lamports != null ? formatFeeUsd(lamportsToUsd(lamports, t.solPriceUsd)) : null);
  const reclaim = t ? formatSolFromLamports(t.reclaimLamports) : null;

  const ownTitle = (title: string) => (subpage ? null : <h3 className="review-modal__section-title">{title}</h3>);
  if (phase === "confirmed") {
    return (
      <section className="review-modal__section swap-confirm swap-confirm--settled" aria-label={label}>
        {ownTitle(cleanupCompleteTitle(kind))}
        <span className="swap-confirm__alert swap-confirm__alert--success" aria-hidden="true">
          <ButtonIcon src={checkBadgeUrl} size={40} />
        </span>
        <div className="swap-confirm__settled-block">
          <p className="swap-confirm__settled-label">{CLEANUP_COMPLETE_RECEIVED_LABEL}</p>
          <p className="swap-confirm__settled-amount">
            <img className="swap-confirm__settled-icon" src={resolveTokenIcon("sol.svg").url} alt="" width={24} height={24} />
            <span>~{reclaim ?? "0"} SOL</span>
          </p>
          <p className="swap-confirm__settled-swapped">{cleanupCompleteWhat(kind, tokens.map((x) => x.symbol).join(", "))}</p>
        </div>
        <ModalActionsFooter
          secondary={explorer
            ? { kind: "external-link", label: LEND_VIEW_TRANSACTION, href: explorer, newTab: true, ariaLabel: `${LEND_VIEW_TRANSACTION}. Opens Solscan in a new tab.` }
            : { kind: "button", label: LEND_CLOSE_LABEL, onClick: onDone }}
          primary={{ kind: "button", label: LEND_DONE_LABEL, onClick: onDone }}
        />
      </section>
    );
  }

  if (phase === "failed" && failure) {
    const copy = cleanupFailureCopy(kind, failure);
    const mark = MARK[failure] ?? alertCircleUrl;
    const tone = mark === clockUrl ? "clock" : mark === xCircleUrl ? "cross" : "warning";
    return (
      <section className="review-modal__section swap-confirm" aria-label={label}>
        {ownTitle(copy.title)}
        <span className={`swap-confirm__alert swap-confirm__alert--${tone}`} aria-hidden="true">
          <ButtonIcon src={mark} size={40} />
        </span>
        <p className="modal__intro">{copy.desc}</p>
        {copy.note && <p className="modal__intro">{copy.note}</p>}
        {explorer && failure !== "not_landed" && (
          <p className="swap-confirm__transaction"><a href={explorer} target="_blank" rel="noopener noreferrer">{LEND_VIEW_TRANSACTION}</a></p>
        )}
        {cleanupOffersRetry(failure) ? (
          <ModalActionsFooter secondaryLabel={LEND_CANCEL_LABEL} onSecondary={onCancel}
            primary={{ kind: "button", label: failure === "expired" ? LEND_REFRESH_LABEL : LEND_RETRY_LABEL, onClick: onRetry }} />
        ) : (
          <div className="review-modal__footer review-modal__footer--actions">
            <button type="button" className="review-modal__tertiary-action" onClick={onCancel}>{LEND_CLOSE_LABEL}</button>
          </div>
        )}
      </section>
    );
  }

  const ready = phase === "ready";
  const busyLabel = phase === "preparing" ? LEND_PREPARING : phase === "awaiting_wallet" ? LEND_AWAITING_WALLET : phase === "confirming" ? LEND_CONFIRMING : null;
  const afterApproval = phase === "awaiting_wallet" || phase === "confirming";
  const fee = t ? formatSolFromLamports(t.networkFeeLamports) : null;
  const reclaimUsd = usdUnder(t?.reclaimLamports);
  const feeUsd = usdUnder(t?.networkFeeLamports);
  const named = tokens.slice(0, NAMED_TOKENS).map((x) => x.symbol).join(", ");
  const more = tokens.length - NAMED_TOKENS;
  return (
    <section className="review-modal__section swap-confirm" aria-label={label}>
      {ownTitle(label)}
      {/* The tokens, as Review Swap lists a Trim's — without a status per token: one transaction does them all. */}
      <ul className="trim-list trim-list--status">
        {tokens.map((x) => (
          <li key={x.mint} className="trim-row trim-row--status">
            <CleanupTokenIcon url={x.iconUrl} />
            <span className="trim-row__main">
              <span className="trim-row__symbol">{x.symbol}</span>
            </span>
            {kind === "burn" && x.amountRaw != null && x.decimals != null && (
              <span className="trim-row__meta">{cleanupTokenAmountText(x.amountRaw, x.decimals)}</span>
            )}
          </li>
        ))}
      </ul>
      <dl className="review-modal__metrics swap-confirm__terms">
        <div className="review-modal__metric">
          <dt className="review-modal__metric-label">{CLEANUP_TOKENS_LABEL(kind)}</dt>
          <dd className="review-modal__metric-value">
            {named}
            {more > 0 && <>{" "}<span className="badge badge--neutral">+{more}</span></>}
          </dd>
        </div>
        {reclaim && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label metric__label--with-info">
              {CLEANUP_BACK_LABEL}
              <InfoPopover label={CLEANUP_BACK_INFO_LABEL} align="right" strategy="fixed">
                <p className="info-popover__text">{CLEANUP_BACK_INFO}</p>
              </InfoPopover>
            </dt>
            <dd className="review-modal__metric-value">
              ~{reclaim} SOL
              {reclaimUsd && <span className="swap-confirm__value-usd">{reclaimUsd}</span>}
            </dd>
          </div>
        )}
        {fee && (
          <div className="review-modal__metric">
            <dt className="review-modal__metric-label">{LEND_NETWORK_FEE_LABEL}</dt>
            <dd className="review-modal__metric-value">
              {fee} SOL
              {feeUsd && <span className="swap-confirm__value-usd">{feeUsd}</span>}
            </dd>
          </div>
        )}
      </dl>
      <div className="review-modal__footer review-modal__footer--actions">
        {!afterApproval && <button type="button" className="review-modal__tertiary-action" onClick={onCancel}>{LEND_CANCEL_LABEL}</button>}
        {ready && demo && (
          <span className="swap-confirm__approve-wrap">
            <button type="button" className="review-modal__primary-action review-modal__primary-action--unavailable" aria-disabled="true" onClick={(e) => e.preventDefault()}>
              <span>{LEND_APPROVE_LABEL}</span>
            </button>
            <span className="swap-confirm__approve-tip" role="tooltip">{SWAP_CONFIRM_DEMO_DISABLED}</span>
          </span>
        )}
        {ready && !demo && (
          <button type="button" className="review-modal__primary-action" onClick={onApprove}><span>{LEND_APPROVE_LABEL}</span></button>
        )}
        {busyLabel && (
          <button type="button" className="review-modal__primary-action review-modal__primary-action--busy" aria-disabled="true" onClick={(e) => e.preventDefault()}>
            <span className="swap-confirm__spinner" aria-hidden="true" />
            <span role="status" aria-live="polite">{busyLabel}</span>
          </button>
        )}
      </div>
    </section>
  );
}
