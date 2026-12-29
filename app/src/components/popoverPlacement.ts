/**
 * popoverPlacement — PURE. Whether an info icon's hover text opens above the icon. Owner, 2026-12-28: "make them open
 * upward when there isn't enough room" (the last row of a Portfolio table cut the text off at the bottom of the window).
 */

/** Space kept between the hover text and the edge of the window, and between it and the icon. */
export const POPOVER_VIEWPORT_MARGIN = 8;
export const POPOVER_ICON_GAP = 4;

/**
 * The preferred side when the text fits there; the other when it fits only there; the roomier one when it fits on neither.
 * `iconTop` / `iconBottom` are measured from the top of the window.
 */
export function popoverOpensUp(args: { prefersUp: boolean; iconTop: number; iconBottom: number; popoverHeight: number; windowHeight: number }): boolean {
  const need = args.popoverHeight + POPOVER_ICON_GAP + POPOVER_VIEWPORT_MARGIN;
  const above = args.iconTop, below = args.windowHeight - args.iconBottom;
  const preferred = args.prefersUp ? above : below, other = args.prefersUp ? below : above;
  if (preferred >= need || preferred >= other) return args.prefersUp;
  return !args.prefersUp;
}
