/**
 * vettingTable.fixtures — the Vetting table's search and pages (2026-12-14).
 *   VT-1 search matches protocol or product, every word, any case or accent; an empty query keeps every row
 *   VT-2 pages: up to 7 every number is shown; longer runs keep the first, the last and the current's neighbours
 *   VT-3 wiring: 10 rows a page by default, a new search goes back to page 1, both tables use the one pagination
 *   VT-4 sorting by score or vetting date: newest/highest first, then oldest/lowest, then the table's own order
 *   VT-5 wiring: both headers sort, a sort goes back to page 1, Lucide arrows; the search field has a search icon
 *   VT-6 SearchField (Vetting + Support): Lucide search icon, our own Lucide x clear (only with text; Escape too), browser's hidden
 */
import { readFileSync } from "node:fs";
import type { FixtureCheck } from "./fixtureCheck";
import { VETTING_ROWS_PER_PAGE_DEFAULT, VETTING_SCORE_ROWS, filterVettingRows, nextVettingSort, sortVettingRows, vettedOnTime } from "../../state/vettingState";
import { visiblePages } from "../../components/TablePagination";

export function runVettingTableFixtureChecks(): FixtureCheck[] {
  const checks: FixtureCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });
  const rows = [
    { protocol: "Jupiter", product: "JupSOL liquid staking" },
    { protocol: "Jupiter", product: "Jupiter Lend USDC" },
    { protocol: "Sanctum", product: "hSOL liquid staking" },
    { protocol: "Solana", product: "Native validator staking" },
  ];
  const names = (q: string) => filterVettingRows(rows, q).map((r) => r.product).join("|");
  add("VT-1: search matches protocol or product, every word, any case; empty keeps everything",
    names("jupiter") === "JupSOL liquid staking|Jupiter Lend USDC" && names("HSOL") === "hSOL liquid staking"
      && names("jupiter lend") === "Jupiter Lend USDC" && names("staking sol") === "JupSOL liquid staking|hSOL liquid staking|Native validator staking"
      && names("  ") === rows.map((r) => r.product).join("|") && names("zzz") === ""
      && filterVettingRows(VETTING_SCORE_ROWS, "").length === VETTING_SCORE_ROWS.length,
    names("staking sol"));

  const show = (c: number, n: number) => visiblePages(c, n).map((p) => (p === "gap" ? "…" : p + 1)).join(" ");
  add("VT-2: up to 7 pages all shown; longer runs: first, last, neighbours, with gaps",
    show(0, 2) === "1 2" && show(3, 7) === "1 2 3 4 5 6 7"
      && show(0, 26) === "1 2 3 4 5 … 26" && show(12, 26) === "1 … 12 13 14 … 26" && show(25, 26) === "1 … 22 23 24 25 26"
      && show(4, 26) === "1 … 4 5 6 … 26",
    `${show(0, 26)} / ${show(12, 26)} / ${show(25, 26)}`);

  const page = readFileSync(`${process.cwd()}/src/pages/VettingPage.tsx`, "utf8");
  const liquid = readFileSync(`${process.cwd()}/src/components/LiquidAssetsCard.tsx`, "utf8");
  add("VT-3: 10 rows a page; a new search returns to page 1; both tables use the one pagination",
    VETTING_ROWS_PER_PAGE_DEFAULT === 10
      && /setQuery\(q\);\s*setPage\(0\);/.test(page)
      && page.includes("<TablePagination") && liquid.includes("<TablePagination") && !liquid.includes('className="table-pagination"'),
    "wiring");

  const sample = [
    { product: "a", total: "6.86", vettedOn: "Aug 11, 2026" },
    { product: "b", total: "7.08", vettedOn: "Dec 14, 2026" },
    { product: "c", total: "4.22", vettedOn: "Jul 16, 2026" },
    { product: "d", total: "7.08", vettedOn: "Aug 11, 2026" },
  ];
  const order = (key: "score" | "date", dir: "asc" | "desc") => sortVettingRows(sample, { key, dir }).map((r) => r.product).join("");
  const cycle = [nextVettingSort(null, "score"), nextVettingSort({ key: "score", dir: "desc" }, "score"), nextVettingSort({ key: "score", dir: "asc" }, "score"), nextVettingSort({ key: "score", dir: "asc" }, "date")];
  add("VT-4: sort by score and date both ways (ties keep the table's order); clicks go desc → asc → off; dates read",
    order("score", "desc") === "bdac" && order("score", "asc") === "cabd" && order("date", "desc") === "badc" && order("date", "asc") === "cadb"
      && sortVettingRows(sample, null).map((r) => r.product).join("") === "abcd"
      && JSON.stringify(cycle) === JSON.stringify([{ key: "score", dir: "desc" }, { key: "score", dir: "asc" }, null, { key: "date", dir: "desc" }])
      && VETTING_SCORE_ROWS.every((r) => !Number.isNaN(vettedOnTime(r.vettedOn)) && !Number.isNaN(Number.parseFloat(r.total)))
      && vettedOnTime("Dec 14, 2026") === Date.UTC(2026, 11, 14) && Number.isNaN(vettedOnTime("soon")),
    `${order("score", "desc")} ${order("date", "desc")}`);

  add("VT-5: both headers sort and return to page 1, with Lucide arrows; the search field shows a search icon",
    page.includes('sortHeader("date", "Last vetting date")') && page.includes('sortHeader("score", "Security score", true)')
      && /setSort\(\(s\) => nextVettingSort\(s, key\)\);\s*setPage\(0\);/.test(page) && page.includes("aria-sort=")
      && ["arrow-up-down", "arrow-up", "arrow-down"].every((n) => page.includes(`assets/icons/ui/${n}.svg`))
      && page.includes("<SearchField"),
    "wiring");

  const css = readFileSync(`${process.cwd()}/src/styles/dashboard.css`, "utf8");
  const field = readFileSync(`${process.cwd()}/src/components/SearchField.tsx`, "utf8");
  const support = readFileSync(`${process.cwd()}/src/pages/SupportPage.tsx`, "utf8");
  add("VT-6: one SearchField on Vetting and Support — search icon, our own clear (only with text, Escape too), browser's hidden",
    field.includes("assets/icons/ui/search.svg") && field.includes("assets/icons/ui/close.svg")
      && /\{value && \(\s*<button\s+type="button"\s+className="search-field__clear"/.test(field)
      && field.includes("aria-label={SEARCH_CLEAR_LABEL}") && field.includes('e.key === "Escape"')
      && page.includes("<SearchField") && support.includes("<SearchField") && !/type="search"/.test(page + support)
      && /\.search-field__input::-webkit-search-cancel-button[\s\S]*?display: none;/.test(css),
    "wiring");
  return checks;
}
