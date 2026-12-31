/**
 * GoldTestingPage — every tokenized-gold (PAXG / RWA) case, one at a time, at /testing/gold (Ashot, 2026-12-24). INTERNAL: the
 * same build-time gate as /testing, never linked from the product.
 *
 * Each case is drawn in a frame of its own (/testing/gold?frame=<key>). The frame is a separate document, so a dialog opened in
 * the case never covers its explanation or the Next button, and nothing one case kept (a month, a quote, the clock) reaches the
 * next one. What has been checked is remembered in this browser only.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { GOLD_TESTING_PAGE_ROUTE } from "./internalTestingRoute";
import type { GoldCaseGroup } from "./goldTesting/goldCase";
import { GOLD_CASE_GROUPS } from "./goldTesting/goldCases";
import { installGoldClock } from "./goldTesting/goldClock";
import "../styles/dashboard.css";
import "./testingPage.css";

/** One review page: its cases, its own address, and where "checked" is remembered. The token check's page (2026-12-29) is a second one. */
export interface CasePage { groups: GoldCaseGroup[]; route: string; title: string; checkedKey: string; notReviewed?: readonly string[] }
/** Cases added or reworded after the owner's review (everything since the commit of 2026-12-29). The page opens on these alone;
 *  "Show all cases" brings the rest back. */
const GOLD_NOT_REVIEWED = [
  "plan-sol-keeps-50", "plan-paxg-server-refuses", "plan-btc-keeps-50", "plan-two-parts-keep-50", "plan-small-contribution", "plan-occasional-amount-removed",
  "port-list-token-no-price", "port-list-token-priced", "port-list-token-price-failed", "port-both-left-out", "port-own-token-no-price", "port-own-tokens-no-price",
  "port-vetting", "port-support-vetting", "sell-off-beside", "sell-off-beside-one-at-a-time", "sell-none-other-no-price", "sell-off-buffer-short", "other-off-rebalance", "dash-off-no-paxg",
  "port-check-cant-sell", "port-check-no-data", "sell-off-other-no-price",
  // 2026-12-31 (owner: "2. Agree", "3. Agree"): every greyed PAXG sale card has the action line with no amount, and the greyed crypto /
  // stablecoin card its amended sentence and its own line. Each case whose card changed on screen. Four more changed and are listed above already:
  // "port-list-token-price-failed", "port-own-token-no-price", "port-own-tokens-no-price", "sell-off-other-no-price".
  "sell-card-over-limit", "sell-card-no-quote", "sell-card-blocked-other-shows", "sell-card-blocked-sol-shows", "sell-none-not-movable", "sell-none-paused", "sell-none-move-unknown",
  "sell-off-over-limit", "other-ontrack-frozen",
  // 2026-12-31, later (owner: "approve"): the Crypto Only sale cut by the 1% limit while another token has no price; and the grey card with no line, after review.
  "sell-off-part-other-no-price", "sell-none-paxg-and-other-no-price",
] as const;
const GOLD_PAGE: CasePage = { notReviewed: GOLD_NOT_REVIEWED, groups: GOLD_CASE_GROUPS, route: GOLD_TESTING_PAGE_ROUTE, title: "Gold cases", checkedKey: "wealthsmith.goldTesting.checked.v1" };
const allOf = (page: CasePage) => page.groups.flatMap((g) => g.cases.map((c, i) => ({ ...c, no: `${g.letter}${i + 1}`, group: g.title })));
/** The app's desktop layout starts at 1280 pixels: a narrower frame is drawn at that width and shrunk to fit. */
const DESKTOP_PX = 1280;
const readChecked = (key: string): string[] => { try { const v: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };

export default function GoldTestingPage() {
  return <CaseReviewPage page={GOLD_PAGE} />;
}

export function CaseReviewPage({ page }: { page: CasePage }) {
  const query = new URLSearchParams(window.location.search);
  const frame = query.get("frame");
  if (frame != null) return <GoldCaseFrame id={frame} page={page} />;
  return <GoldCaseBrowser first={query.get("case")} page={page} />;
}

function GoldCaseFrame({ id, page }: { id: string; page: CasePage }) {
  const [node] = useState(() => { installGoldClock(); return allOf(page).find((c) => c.key === id)?.render() ?? <p>There is no case “{id}”.</p>; });
  return <div className="gold-testing__screen">{node}</div>;
}

function GoldCaseBrowser({ first, page }: { first: string | null; page: CasePage }) {
  const EVERY = useMemo(() => allOf(page), [page]);
  const fresh = useMemo(() => new Set(page.notReviewed ?? []), [page]);
  const [onlyFresh, setOnlyFresh] = useState(() => fresh.size > 0 && (first == null || fresh.has(first)));
  const ALL = useMemo(() => (onlyFresh ? EVERY.filter((c) => fresh.has(c.key)) : EVERY), [EVERY, fresh, onlyFresh]);
  const shown = (c: { key: string }) => !onlyFresh || fresh.has(c.key);
  const CHECKED_KEY = page.checkedKey;
  const [key, setKey] = useState(() => ALL.find((c) => c.key === first)?.key ?? ALL[0]?.key ?? "");
  const [run, setRun] = useState(0);
  const [checked, setChecked] = useState(() => readChecked(page.checkedKey));
  const at = Math.max(0, ALL.findIndex((c) => c.key === key));
  const current = ALL[at];
  const list = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / DESKTOP_PX)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const done = useMemo(() => new Set(checked), [checked]);
  const go = (next: string) => { setKey(next); setRun(0); window.history.replaceState(null, "", `?case=${next}`); };
  useEffect(() => { list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }); }, [key]);
  const toggle = () => {
    const next = done.has(current.key) ? checked.filter((k) => k !== current.key) : [...checked, current.key];
    setChecked(next);
    try { window.localStorage.setItem(CHECKED_KEY, JSON.stringify(next)); } catch { /* storage refused: this visit only */ }
  };
  return (
    <div className="gold-testing">
      <nav className="gold-testing__list" aria-label={page.title} ref={list}>
        <h1 className="gold-testing__title">{page.title}</h1>
        <p className="gold-testing__count">{ALL.filter((c) => done.has(c.key)).length} of {ALL.length} checked</p>
        {fresh.size > 0 && <label className="gold-testing__count"><input type="checkbox" checked={!onlyFresh} onChange={() => setOnlyFresh((v) => !v)} /> Show all cases ({EVERY.length})</label>}
        {page.groups.filter((g) => g.cases.some(shown)).map((g) => (
          <details key={g.letter} open={g.title === current.group || undefined}>
            <summary>{g.letter} · {g.title} ({g.cases.filter((c) => shown(c) && done.has(c.key)).length}/{g.cases.filter(shown).length})</summary>
            {g.cases.map((c, i) => shown(c) && (
              <button key={c.key} type="button" className="gold-testing__item" aria-current={c.key === current.key ? "page" : undefined} onClick={() => go(c.key)}>
                <span>{g.letter}{i + 1}</span><span>{c.title}{c.problem ? " ⚠" : ""}</span>{done.has(c.key) && <span aria-label="checked">✓</span>}
              </button>
            ))}
          </details>
        ))}
      </nav>
      <main className="gold-testing__case">
        <header className="gold-testing__about">
          <div className="gold-testing__bar">
            <h2>{current.no} · {current.title}</h2>
            <label><input type="checkbox" checked={done.has(current.key)} onChange={toggle} /> Checked</label>
            <button type="button" className="testing-page__filter" onClick={() => setRun((n) => n + 1)}>Start Over</button>
            <button type="button" className="testing-page__filter" disabled={at === 0} onClick={() => go(ALL[at - 1].key)}>Previous</button>
            <button type="button" className="testing-page__filter" disabled={at === ALL.length - 1} onClick={() => go(ALL[at + 1].key)}>Next</button>
          </div>
          <p>{current.setup}</p>
          <div className="gold-testing__notes">
            {current.steps && <div><strong>Do</strong><ol>{current.steps.map((s) => <li key={s}>{s}</li>)}</ol></div>}
            <div><strong>Look at</strong><ul>{current.look.map((s) => <li key={s}>{s}</li>)}</ul></div>
          </div>
          {current.problem && <p className="gold-testing__problem"><strong>Known issue:</strong> {current.problem}</p>}
        </header>
        <div className="gold-testing__stage" ref={stage}>
        <iframe key={`${current.key}:${run}`} className="gold-testing__frame" title={current.title} src={`${page.route}?frame=${encodeURIComponent(current.key)}`} style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})` }} />
        </div>
      </main>
    </div>
  );
}
