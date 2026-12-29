/**
 * DonutAllocationChart — composition (donut) allocation chart per
 * components/donut-allocation-chart.md. Shows the composition of a portfolio or
 * asset group by percentage and value: a rounded-segment ring, a center total,
 * dotted leader-line callouts, and a legend.
 *
 * Purely presentational and data-driven: segments, values, percentages, and
 * colors are provided by the caller. It calculates no value, price, percentage,
 * or category. When there is no priced total it shows the unavailable state in
 * the same card — never a fake chart; while data loads it shows a skeleton.
 *
 * The donut is a FIXED pixel size (so the center value can match the dashboard
 * metric typography exactly) and is horizontally centered in the card. The SVG is
 * sized 1:1 with the card width (the legend is an overlay), so leader lines can
 * reach the card edges and label text renders at its true pixel size.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { usdValue } from "./deployTable";
import LegendMarker from "./LegendMarker";

/** Whole-dollar USD (no cents) for the hover popover value. */
/** A callout's share: whole percent, or "<1%" for a slice above 0 that would round to 0 or 1 (2026-12-21). */
export const calloutPct = (percent: number): string => (percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`);

export interface DonutSegment {
  id: string;
  label: string;
  valueUsd: number;
  /** Share of the priced whole, 0–100. */
  percent: number;
  /** CSS custom-property name, e.g. "--color-chart-series-1". */
  colorToken: string;
  /** Render a leader-line callout for this segment (desktop widths only). */
  callout?: boolean;
  /** What a grouped slice ("Other") holds, largest first: listed in its hover box. */
  members?: readonly string[];
}

/** At most this many names in the box; the rest as a number ("+4 more"). */
const MAX_MEMBERS = 6;
export const membersText = (names: readonly string[]): string =>
  names.length > MAX_MEMBERS ? `${names.slice(0, MAX_MEMBERS).join(", ")} +${names.length - MAX_MEMBERS} more` : names.join(", ");

/**
 * PURE. Where each slice is drawn, in degrees clockwise from the top (exported for the fixtures).
 */
export function donutArcs(segments: readonly DonutSegment[]) {
  // Cumulative arcs, clockwise from the top. Each segment is inset by INSET_DEG on
  // both ends so adjacent round caps leave GAP_PX between them (a real gap that no
  // longer collapses on small slices). A slice too small to keep a drawn arc after
  // the inset falls back to a centered minimum arc (a rounded dot), so tiny
  // adjacent slices still don't overlap.
  //
  // ROOM FOR A TINY SLICE (Ashot, 2026-12-21: a $4 SOL/USDC position among $27,884 sat on its neighbours' ends with
  // no gaps). A slice above 0% but too small for its dot plus a gap on each side is DRAWN with exactly that much
  // room, and the other slices give it up in proportion. Only the drawing changes: every figure shown is the real one.
  const rawSweeps = segments.map((seg) => (Math.max(0, seg.percent) / 100) * 360);
  const isTiny = (sw: number) => sw > 0 && sw < TINY_SLICE_DEG;
  const tinyRoom = rawSweeps.filter(isTiny).length * TINY_SLICE_DEG;
  const largeTotal = rawSweeps.filter((sw) => !isTiny(sw)).reduce((n, sw) => n + sw, 0);
  // The ring keeps its total: the tiny slices' own share stays, and the large ones give up only the extra room.
  const tinyOwn = rawSweeps.filter(isTiny).reduce((n, sw) => n + sw, 0);
  const largeScale = tinyRoom > 0 && largeTotal > tinyRoom ? (largeTotal + tinyOwn - tinyRoom) / largeTotal : 1;
  const drawnSweeps = rawSweeps.map((sw) => (largeScale === 1 ? sw : isTiny(sw) ? TINY_SLICE_DEG : sw * largeScale));
  let cursor = 0;
  return segments.map((seg, i) => {
    const sweep = drawnSweeps[i];
    const rawStart = cursor;
    const rawEnd = cursor + sweep;
    cursor = rawEnd;
    const mid = rawStart + sweep / 2;
    let start = rawStart + INSET_DEG;
    let end = rawEnd - INSET_DEG;
    if (end - start < MIN_ARC_DEG) {
      start = mid - MIN_ARC_DEG / 2;
      end = mid + MIN_ARC_DEG / 2;
    }
    return { seg, sweep, start, end, mid };
  });
}

interface Props {
  totalValueUsd: number | null;
  /** Formatted center value, e.g. "$35,000". */
  centerLabel: string;
  /** Why the center shows no total: a box on hover or keyboard focus of the "—". */
  centerReason?: string;
  segments: DonutSegment[];
  /** Message shown (in the same card) when there is no priced total. */
  emptyState: string;
  /** Optional caption, e.g. "Excludes positions without a sourced price." */
  warning?: string;
  /** Accessible summary, e.g. "Portfolio allocation: Crypto 87%, Stables 13%." */
  ariaSummary: string;
  /** Show a skeleton while the underlying data is still loading. */
  loading?: boolean;
}

const MIN_H = 220;
const R = 68;
const STROKE = 18;
const CIRC = 2 * Math.PI * R;
/** Visible gap between adjacent segments, AFTER the round caps (px). */
const GAP_PX = 4;
const GAP_DEG = (GAP_PX / CIRC) * 360;
/** Reach of one round line-cap (half the stroke), as an angle. */
const CAP_DEG = (STROKE / 2 / CIRC) * 360;
/** Inset each segment end by a full cap + half the gap, so two adjacent round
 *  caps always leave GAP_PX between them regardless of slice size. */
const INSET_DEG = CAP_DEG + GAP_DEG / 2;
/** Minimum drawn arc so a tiny slice still renders (as a rounded dot) without its
 *  caps overrunning the neighbours. */
const MIN_ARC_DEG = 2;
/** The room a tiny slice is drawn with: its dot plus a full gap to each neighbour's round end. */
const TINY_SLICE_DEG = MIN_ARC_DEG + 2 * INSET_DEG;
/** Anchor just under the segment's outer edge so leaders emerge from the color. */
const ANCHOR_R = R + STROKE / 2 - 3;
const FALLBACK_W = 640;
/** Below this width, drop callouts and stack the legend under the chart. */
const CALLOUT_MIN_W = 460;
/** Right-side space reserved for the overlaid legend. */
const LEGEND_RESERVE = 134;
const LABEL_PAD = 6;
/** Min vertical spacing between stacked (distributed) callouts. */
const ROW_H = 40;

/** Point on a circle at `deg` clockwise from the top. */
function polar(cx: number, cy: number, deg: number, r: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** Clockwise arc path from `startDeg` to `endDeg` (degrees clockwise from top). */
function arc(cx: number, cy: number, startDeg: number, endDeg: number, r: number) {
  const s = polar(cx, cy, startDeg, r);
  const e = polar(cx, cy, endDeg, r);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

/** Callout side for a segment's mid-angle: right half is 0–180° clockwise from top. */
function isRight(mid: number) {
  return ((mid % 360) + 360) % 360 < 180;
}

/** The hover and keyboard-focus area over a "—" in the middle of the ring, with why it is there. */
function CenterReason({ reason, x, y }: { reason: string; x: number; y: number }) {
  return (
    <span className="donut__center-why" tabIndex={0} aria-label={reason} style={{ left: x, top: y }}>
      <span className="donut__popover donut__center-reason" aria-hidden="true">{reason}</span>
    </span>
  );
}

export default function DonutAllocationChart({
  totalValueUsd,
  centerLabel,
  centerReason,
  segments,
  emptyState,
  warning,
  ariaSummary,
  loading,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(FALLBACK_W);
  // Hover popover: which segment + cursor position within the plot.
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const measure = () => {
      const w = host.clientWidth;
      if (w > 0) setMeasured(w);
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
    // Re-run once the chart (and its host ref) actually mounts after the skeleton.
  }, [loading]);

  if (loading) {
    return (
      <div className="card donut-card">
        {/* Mirror the donut layout: circle centered in the full-width plot, legend
            overlaid on the right — so nothing shifts when it resolves. */}
        <div className="donut">
          <div className="donut__plot donut__plot--skeleton">
            <div className="skeleton skeleton--donut" />
          </div>
          <ul className="donut__legend">
            {[0, 1].map((i) => (
              <li key={i} className="donut__legend-item">
                <span className="skeleton skeleton--dot" />
                <span className="skeleton skeleton--line-short" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (totalValueUsd == null || segments.length === 0) {
    // Empty state: the donut track ring with a $0 center, and the caption below —
    // so it reads as the real chart waiting for data, not a bare message.
    // Something IS held but none of it could be priced: "—" and why on hover, never the $0 and the
    // sentence of an empty wallet (Ashot, 2026-12-28, D16).
    const EW = 220;
    const EC = EW / 2;
    return (
      <div className="card donut-card donut-card--empty">
        <div className="donut__empty-plot">
          <svg
            className="donut__empty-ring"
            width={EW}
            height={EW}
            viewBox={`0 0 ${EW} ${EW}`}
            role="img"
            aria-label={ariaSummary}
          >
            <circle className="donut__track" cx={EC} cy={EC} r={R} strokeWidth={STROKE} fill="none" />
            <text className="donut__center" x={EC} y={EC} textAnchor="middle" dominantBaseline="central">
              {centerReason ? centerLabel : "$0"}
            </text>
          </svg>
          {centerReason && <CenterReason reason={centerReason} x={EC} y={EC} />}
        </div>
        {!centerReason && <p className="donut__empty-desc">{emptyState}</p>}
      </div>
    );
  }

  const W = Math.max(240, measured);
  const CX = W / 2; // donut centered in the full card width
  const showCallouts = W >= CALLOUT_MIN_W;

  const arcs = donutArcs(segments);

  const calloutSegs = showCallouts ? arcs.filter((a) => a.seg.callout && a.seg.percent > 0) : [];
  // 2 segments (e.g. Crypto/Stables) use a top-fanned pair; more slices distribute
  // vertically down each side (Asset Allocation).
  const distributed = calloutSegs.length > 2;
  const rightCount = calloutSegs.filter((a) => isRight(a.mid)).length;
  const sideMax = Math.max(rightCount, calloutSegs.length - rightCount);
  const H = distributed ? Math.max(MIN_H, sideMax * ROW_H + 40) : MIN_H;
  const CY = H / 2;

  interface Callout {
    id: string;
    label: string;
    pct: string;
    right: boolean;
    labelX: number;
    y: number;
    points: string;
  }

  let callouts: Callout[];
  if (!distributed) {
    // Pair: anchor onto the colored arc (upper-left / upper-right) and run a long
    // dotted leader out to a label near the card edge.
    callouts = calloutSegs.map((a) => {
      const right = isRight(a.mid);
      const target = right ? 40 : 320;
      const anchorAngle = Math.min(a.end - 4, Math.max(a.start + 4, target));
      const anchor = polar(CX, CY, anchorAngle, ANCHOR_R);
      const labelX = right ? W - LEGEND_RESERVE : LABEL_PAD;
      const lineEndX = right ? labelX - 8 : labelX + 8;
      return {
        id: a.seg.id,
        label: a.seg.label,
        pct: calloutPct(a.seg.percent),
        right,
        labelX,
        y: anchor.y,
        points: `${anchor.x.toFixed(1)},${anchor.y.toFixed(1)} ${lineEndX.toFixed(1)},${anchor.y.toFixed(1)}`,
      };
    });
  } else {
    // Distributed: anchor each slice at its mid-angle, then stack the labels down
    // each side without overlapping. Leaders bend from the arc to a short
    // horizontal run into the label.
    const buildSide = (right: boolean): Callout[] => {
      const rows = calloutSegs
        .filter((a) => isRight(a.mid) === right)
        .map((a) => {
          const anchorAngle = Math.min(a.end - 3, Math.max(a.start + 3, a.mid));
          const anchor = polar(CX, CY, anchorAngle, ANCHOR_R);
          return { seg: a.seg, anchor, y: anchor.y };
        })
        .sort((x, y) => x.anchor.y - y.anchor.y);
      // Push down to enforce spacing, then shift up if it overflows the bottom.
      let prev = -Infinity;
      for (const row of rows) {
        row.y = Math.max(row.anchor.y, prev + ROW_H);
        prev = row.y;
      }
      const overflow = (rows.length ? rows[rows.length - 1].y : 0) - (H - 14);
      if (overflow > 0) for (const row of rows) row.y -= overflow;
      const top = rows.length ? rows[0].y : 0;
      if (top < 16) for (const row of rows) row.y += 16 - top;

      const labelX = right ? W - LEGEND_RESERVE : LABEL_PAD;
      const lineEndX = right ? labelX - 8 : labelX + 8;
      const bendX = right ? lineEndX - 24 : lineEndX + 24;
      return rows.map((row) => ({
        id: row.seg.id,
        label: row.seg.label,
        pct: calloutPct(row.seg.percent),
        right,
        labelX,
        y: row.y,
        points: `${row.anchor.x.toFixed(1)},${row.anchor.y.toFixed(1)} ${bendX.toFixed(1)},${row.y.toFixed(1)} ${lineEndX.toFixed(1)},${row.y.toFixed(1)}`,
      }));
    };
    callouts = [...buildSide(true), ...buildSide(false)];
  }

  return (
    <div className="card donut-card">
      <div className="donut">
        <div className="donut__plot" ref={hostRef}>
          <svg
            className="donut__svg"
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={ariaSummary}
          >
            {/* Leaders first — behind the track ring and segments. */}
            {callouts.map((c) => (
              <polyline key={`${c.id}-leader`} className="donut__leader" fill="none" points={c.points} />
            ))}

            {/* Track ring — light-grey background donut. */}
            <circle className="donut__track" cx={CX} cy={CY} r={R} strokeWidth={STROKE} fill="none" />

            {/* Segments — thick, rounded, with gaps. */}
            {arcs
              .filter((a) => a.sweep > 0.01)
              .map((a) => (
                <path
                  key={a.seg.id}
                  className="donut__segment"
                  d={arc(CX, CY, a.start, a.end, R)}
                  fill="none"
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  style={{ stroke: `var(${a.seg.colorToken})` } as CSSProperties}
                  onMouseMove={(e) => {
                    const rect = hostRef.current?.getBoundingClientRect();
                    if (rect) setHover({ id: a.seg.id, x: e.clientX - rect.left, y: e.clientY - rect.top });
                  }}
                  onMouseLeave={() => setHover(null)}
                />
              ))}

            {/* Callout labels — on top of the segments. */}
            {callouts.map((c) => (
              <g key={`${c.id}-label`}>
                <text
                  className="donut__callout-label"
                  x={c.labelX}
                  y={c.y - 2}
                  textAnchor={c.right ? "end" : "start"}
                >
                  {c.label}
                </text>
                <text
                  className="donut__callout-pct"
                  x={c.labelX}
                  y={c.y + 18}
                  textAnchor={c.right ? "end" : "start"}
                >
                  {c.pct}
                </text>
              </g>
            ))}

            {/* Center total — metric typography, matching the dashboard metric value. */}
            <text
              className="donut__center"
              x={CX}
              y={CY}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {centerLabel}
            </text>
          </svg>

          {centerReason && <CenterReason reason={centerReason} x={CX} y={CY} />}

          {/* Hover popover: segment label, its USD value, and share of portfolio. */}
          {hover && (() => {
            const seg = segments.find((s) => s.id === hover.id);
            if (!seg) return null;
            const openBelow = hover.y < 84;
            return (
              <div
                className="donut__popover"
                role="status"
                style={{
                  left: Math.min(Math.max(hover.x, 80), W - 80),
                  top: hover.y,
                  transform: openBelow
                    ? "translate(-50%, 16px)"
                    : "translate(-50%, calc(-100% - 16px))",
                }}
              >
                <div className="donut__popover-label">{seg.label}</div>
                <div className="donut__popover-value">{usdValue(seg.valueUsd)}</div>
                <div className="donut__popover-pct">{calloutPct(seg.percent)} of portfolio</div>
                {seg.members && seg.members.length > 0 && <div className="donut__popover-members">{membersText(seg.members)}</div>}
              </div>
            );
          })()}
        </div>

        <ul className="donut__legend">
          {segments.map((seg) => (
            <li key={seg.id} className="donut__legend-item">
              <LegendMarker variant="dot" colorToken={seg.colorToken} />
              <span>{seg.label}</span>
            </li>
          ))}
        </ul>
      </div>
      {warning && <p className="card__caption">{warning}</p>}
    </div>
  );
}
