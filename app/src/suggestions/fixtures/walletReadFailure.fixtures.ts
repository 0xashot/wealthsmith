/**
 * walletReadFailure.fixtures — a failed wallet read never throws away a good one (2026-12-14).
 *   WRF-1 a failed refresh keeps the last good read of the SAME wallet exactly as it was — no note (Ashot 2026-12-14)
 *   WRF-2 with no earlier read — or one of ANOTHER wallet — the hard error is shown, with no positions
 *   WRF-3 one automatic re-read per failure streak: the first failure retries, the next waits for the user (the
 *         count follows the wallet, also when there is no good read yet — never a re-read loop)
 *   WRF-4 the wallet read uses the rule at both of its failure points, remembers each completed read, forgets it on
 *         disconnect, and the Dashboard shows the error instead of staying silent
 *   WRF-5 the hard error is a banner: warning icon, the message, then Refresh, which reads the wallet again
 *   WRF-6 the kept read is one per app (it survives a page change), is never handed to another wallet, and is
 *         forgotten on disconnect
 *   WRF-7 a kept read that was itself incomplete keeps its own warning, unchanged
 *   WRF-9 the Portfolio becomes its own error page — heading, text, Try again — with no header or suggestions panel,
 *         and its read stays mounted so Try again and the automatic retry carry on
 *   WRF-10 while the wallet cannot be read, the total says it waits for it; Safety Buffer, Projected Growth and
 *         Allocation show no text (Ashot); no setup prompts and no recommended amounts
 *   WRF-8 screens: the Portfolio shows the note too; the suggestions panel stops waiting for "the next read" when
 *         the refresh failed; a wallet that could not be read is not shown as $0 or as the hand-added assets alone
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { WALLET_READ_RETRY_DELAY_MS, forgetGoodRead, goodReadFor, rememberGoodRead, shouldAutoRetryRead, stateAfterFailedRead } from "../../wallet/walletReadFailure";
import { LIVE_WALLET_WARNING_TOKEN2022 } from "../../state/approvedCopy";
import { LIVE_WALLET_ERROR_ALL, WALLET_READ_WAITING } from "../../state/approvedCopy";

export function runWalletReadFailureFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const copy = { error: LIVE_WALLET_ERROR_ALL };
  const WALLET_A = "wallet-a";
  const WALLET_B = "wallet-b";
  interface ReadState { status: string; positions: Array<{ symbol: string }>; pricedAsOf?: number; warning?: string; error?: string; loading?: boolean }
  const good: ReadState = { status: "ready", positions: [{ symbol: "SOL" }, { symbol: "USDC" }], pricedAsOf: 1_700_000_000_000, loading: false };

  const kept = stateAfterFailedRead({ owner: WALLET_A, state: good }, WALLET_A, copy);
  add("WRF-1: a failed refresh keeps the last good read of the same wallet exactly as it was, with no note",
    kept.status === "ready" && kept.positions === good.positions && (kept as ReadState).pricedAsOf === good.pricedAsOf
      && kept.warning === undefined && kept.loading === false && kept.error === undefined,
    JSON.stringify(kept));

  const none = stateAfterFailedRead(null, WALLET_A, copy);
  const other = stateAfterFailedRead({ owner: WALLET_A, state: good }, WALLET_B, copy);
  const noOwner = stateAfterFailedRead({ owner: WALLET_A, state: good }, null, copy);
  const notReady = stateAfterFailedRead({ owner: WALLET_A, state: { ...good, status: "loading" } }, WALLET_A, copy);
  const isHardError = (s: { status: string; positions: unknown[]; error?: string }) =>
    s.status === "error" && s.positions.length === 0 && s.error === LIVE_WALLET_ERROR_ALL;
  add("WRF-2: no earlier read, another wallet's read, or an unfinished one → the hard error with no positions",
    [none, other, noOwner, notReady].every(isHardError), JSON.stringify([none, other, noOwner, notReady].map((s) => s.status)));

  add("WRF-3: one automatic re-read per failure streak, after a short pause",
    shouldAutoRetryRead(1) && !shouldAutoRetryRead(2) && !shouldAutoRetryRead(3) && !shouldAutoRetryRead(0)
      && WALLET_READ_RETRY_DELAY_MS === 5_000,
    `delay=${WALLET_READ_RETRY_DELAY_MS}`);

  const hook = readFileSync(`${process.cwd()}/src/wallet/useWalletPortfolio.ts`, "utf8");
  const dashboard = readFileSync(`${process.cwd()}/src/components/DashboardBody.tsx`, "utf8");
  const failurePoints = hook.split("readFailed();").length - 1;
  add("WRF-4: the wallet read uses the rule at both failure points, remembers each completed read, forgets it on disconnect; the Dashboard shows the error",
    failurePoints === 2
      && !hook.includes('setState({ status: "error", positions: [], error: LIVE_WALLET_ERROR_ALL, loading: false })')
      && hook.includes("stateAfterFailedRead(goodReadFor<PortfolioState>(ownerKey), ownerKey,")
      && hook.includes("rememberGoodRead(ownerKey, done);")
      && /reqId\.current\+\+; \/\/ invalidate any in-flight read\s+forgetGoodRead\(\);/.test(hook)
      && hook.includes("if (shouldAutoRetryRead(failuresInARow.current))")
      // The failure count follows the wallet — never reset per read, or the one re-read becomes an endless loop.
      && hook.includes("if (streakOwner.current !== ownerKey) { streakOwner.current = ownerKey; failuresInARow.current = 0; }")
      && hook.split("failuresInARow.current = 0;").length - 1 === 3
      && hook.includes("WALLET_READ_RETRY_DELAY_MS)")
      && dashboard.includes('const readError = demo ? demo.read?.error ?? null : wallet.status === "error" ? wallet.error ?? null : null;')
      && dashboard.includes("{readError && <WalletReadErrorBanner message={readError} onRefresh={wallet.refresh} />}"),
    `failurePoints=${failurePoints}`);

  // WRF-6 — one kept read for the whole app.
  forgetGoodRead();
  const empty = goodReadFor<ReadState>(WALLET_A);
  rememberGoodRead(WALLET_A, good);
  const again = goodReadFor<ReadState>(WALLET_A); // what a newly mounted page finds
  const forOther = goodReadFor<ReadState>(WALLET_B); // another wallet asks: nothing, and A's read is dropped
  const afterOther = goodReadFor<ReadState>(WALLET_A);
  rememberGoodRead(WALLET_A, good);
  forgetGoodRead();
  const afterForget = goodReadFor<ReadState>(WALLET_A);
  add("WRF-6: the kept read is one per app (a newly mounted page finds it), never handed to another wallet, forgotten on disconnect",
    empty === null && again?.state === good && again.owner === WALLET_A && forOther === null && afterOther === null && afterForget === null,
    JSON.stringify({ empty, again: again?.owner, forOther, afterOther, afterForget }));

  const partial: ReadState = { ...good, warning: LIVE_WALLET_WARNING_TOKEN2022 };
  const keptPartial = stateAfterFailedRead({ owner: WALLET_A, state: partial }, WALLET_A, copy);
  const twice = stateAfterFailedRead({ owner: WALLET_A, state: partial }, WALLET_A, copy); // the kept read is never rewritten
  add("WRF-7: a kept read that was itself incomplete keeps its own warning, unchanged, and it never piles up",
    keptPartial.warning === LIVE_WALLET_WARNING_TOKEN2022 && twice.warning === keptPartial.warning
      && partial.warning === LIVE_WALLET_WARNING_TOKEN2022,
    String(keptPartial.warning));

  const portfolio = readFileSync(`${process.cwd()}/src/components/RealWalletPortfolio.tsx`, "utf8");
  const railSrc = readFileSync(`${process.cwd()}/src/components/RealWalletSuggestionsRail.tsx`, "utf8");
  add("WRF-8: the Portfolio shows the note; the suggestions panel stops waiting when the refresh failed; an unread wallet is not $0 or the hand-added assets alone",
    portfolio.includes("const { status, positions, leftOutTokens, unpricedTokens, warning, pricedAsOf, loading: reading, partialRead, usdcMissing, refresh } = useWalletPortfolio();")
      && /\{warning && status !== "idle" && \(\s*<p className="live-wallet__warning" role="status">/.test(portfolio)
      && railSrc.includes("const keptReadShown = useKeptReadShown();")
      && railSrc.includes("const awaitingFreshRead = !keptReadShown && rail != null && rail.available && rail.cards.length > 0 && visibleCards.length === 0;")
      && dashboard.includes("!loading && !manual.pricesLoading && !readError && manual.positions.length > 0")
      && dashboard.includes("const emptyZero = !priced && !value.anyUnpriced && !readError;"),
    "wiring");

  const banner = readFileSync(`${process.cwd()}/src/components/WalletReadErrorBanner.tsx`, "utf8");
  const order = ["triangle-alert.svg", "alert__icon", "{message}", "onClick={onRefresh}", "{LIVE_WALLET_REFRESH}"].map((t) => banner.indexOf(t));
  add("WRF-5: the hard error is a banner — warning icon, the message, then Refresh (reads the wallet again)",
    order.every((n, k) => n > -1 && (k === 0 || n > order[k - 1])) && banner.includes('role="alert"')
      && banner.includes('className="alert alert--info alert--warning alert--inline"'),
    JSON.stringify(order));
  const page = readFileSync(`${process.cwd()}/src/components/WalletReadErrorPage.tsx`, "utf8");
  const portfolioPage = readFileSync(`${process.cwd()}/src/pages/PortfolioPage.tsx`, "utf8");
  add("WRF-9: the Portfolio becomes its own error page (heading, text, Try again); header and panel hidden; the read stays mounted",
    page.includes("{PORTFOLIO_READ_ERROR_TITLE}") && page.includes("{PORTFOLIO_READ_ERROR_BODY}")
      && page.includes("{retrying ? PORTFOLIO_READ_ERROR_RETRYING : PORTFOLIO_READ_ERROR_RETRY}") && page.includes("onClick={onTryAgain}")
      && portfolio.includes('<WalletReadErrorPage onTryAgain={refresh} retrying={status === "loading"} />')
      && portfolio.includes("{readFailed ? (")
      && portfolioPage.includes("{!readFailed && <PageHeader header={p.page_header} />}")
      && portfolioPage.includes("onReadFailedChange={setReadFailed}")
      && portfolioPage.includes("{readFailed ? null : smithOpen ? (")
      // RealWalletPortfolio is never inside a branch: it keeps its place, so its read is not restarted.
      && !/readFailed \? [^:]*<RealWalletPortfolio/.test(portfolioPage),
    "wiring");
  add("WRF-10: with no read, the total and the Dashboard cards wait for the wallet (no setup prompts, no recommended amounts)",
    WALLET_READ_WAITING === "Shown once your wallet can be read."
      && dashboard.includes("{!readError && <p className=\"empty-card__description safety-buffer-empty__desc\">{SAFETY_BUFFER_NEEDS}</p>}")
      && dashboard.includes("<ProjectedGrowthEmptyChart description={readError ? null : growthMissing} />")
      && dashboard.includes("const growthMissing = !goal || status === \"idle\" ? PROJECTED_GROWTH_EMPTY_PROMPT\n    : emptyZero ? PROJECTED_GROWTH_EMPTY_WALLET\n    : projection.status === \"no_contribution\" ? PROJECTED_GROWTH_NO_CONTRIB\n")
      && dashboard.includes("{!targetUsable && !targetLoading && !readError && <p className=\"empty-card__description allocation__empty-desc\">{ALLOCATION_EMPTY_PROMPT}</p>}")
      && dashboard.includes("const targetUsable = !readError && ")
      && dashboard.includes("{readError ? WALLET_READ_WAITING : REAL_WALLET_VALUE_DESC}")
      && dashboard.includes(") : loading || readError ? undefined : ("),
    WALLET_READ_WAITING);
  return checks;
}
