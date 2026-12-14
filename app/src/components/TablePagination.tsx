/**
 * TablePagination — the one pagination bar under a table (Liquid Assets, Vetting): "Rows per page" on the left,
 * Previous / page numbers / Next on the right. Extracted from LiquidAssetsCard unchanged (2026-12-14) so every table
 * pages the same way.
 *
 * Long runs of pages are shortened: the first, the last, and the pages next to the current one, with "…" between
 * ("1 … 4 5 6 … 26"). Up to 7 pages every number is shown, exactly as before.
 */
import ButtonIcon from "./ButtonIcon";
import chevronDownUrl from "../../../assets/icons/ui/chevron-down.svg";

interface Props {
  /** The table's name, for the bar's accessible label ("<label> pagination"). */
  label: string;
  page: number;
  pageCount: number;
  rowsPerPage: number;
  rowsPerPageOptions: readonly number[];
  onPage: (page: number) => void;
  onRowsPerPage: (rows: number) => void;
}

/** PURE. The page buttons to show (0-based), with "gap" where pages are skipped. */
export function visiblePages(current: number, count: number): Array<number | "gap"> {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const keep = new Set([0, count - 1, current - 1, current, current + 1].filter((i) => i >= 0 && i < count));
  // Near either end, show a full run of five so the bar does not jump in width.
  if (current <= 3) [1, 2, 3, 4].forEach((i) => keep.add(i));
  if (current >= count - 4) [count - 5, count - 4, count - 3, count - 2].forEach((i) => keep.add(i));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

export default function TablePagination({ label, page, pageCount, rowsPerPage, rowsPerPageOptions, onPage, onRowsPerPage }: Props) {
  return (
    <nav className="table-pagination" aria-label={`${label} pagination`}>
      <label className="table-pagination__size">
        Rows per page
        {/* Our own chevron, inset from the right edge — the browser's sat against the border (Ashot, 2026-12-02). */}
        <span className="table-pagination__select-wrap">
        <select
          className="table-pagination__select"
          value={rowsPerPage}
          onChange={(e) => onRowsPerPage(Number(e.target.value))}
        >
          {rowsPerPageOptions.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="table-pagination__chevron">
          <ButtonIcon src={chevronDownUrl} size={14} />
        </span>
        </span>
      </label>
      <div className="table-pagination__pages">
        <button
          type="button"
          className="table-pagination__button"
          onClick={() => onPage(page - 1)}
          disabled={page === 0}
          aria-label="Previous page"
        >
          ‹
        </button>
        {visiblePages(page, pageCount).map((p, i) =>
          p === "gap" ? (
            <span key={`gap-${i}`} className="table-pagination__gap" aria-hidden="true">…</span>
          ) : (
            <button
              key={p}
              type="button"
              className={`table-pagination__button${p === page ? " table-pagination__button--current" : ""}`}
              aria-current={p === page ? "page" : undefined}
              onClick={() => onPage(p)}
            >
              {p + 1}
            </button>
          )
        )}
        <button
          type="button"
          className="table-pagination__button"
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount - 1}
          aria-label="Next page"
        >
          ›
        </button>
      </div>
    </nav>
  );
}
