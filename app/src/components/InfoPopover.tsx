/**
 * InfoPopover — a small info icon that reveals a card-styled popover on hover and
 * on keyboard focus (and click-toggle), closing on mouse-leave, blur, or Escape.
 *
 * Informational only (role="tooltip"); it is NOT a navigation action and moves no
 * funds. Callers pass the popover body as children, styled with the shared
 * `.info-popover__*` classes (see dashboard.css).
 *
 * `strategy="fixed"` positions the popover against the VIEWPORT instead of the
 * icon's container — for icons inside a scroll container (e.g. a horizontally
 * scrolling table), where an absolutely-positioned popover would extend into the
 * hidden scroll area and look cut off at the visible edge. The popover is placed
 * under the icon, centered, and clamped to the viewport; align is ignored in this mode.
 *
 * In both modes it opens on the other side when there isn't enough room on the usual
 * one (popoverPlacement.ts; owner, 2026-12-28).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { POPOVER_ICON_GAP, POPOVER_VIEWPORT_MARGIN as VIEWPORT_MARGIN, popoverOpensUp } from "./popoverPlacement";
import infoIconUrl from "../../../assets/icons/ui/info.svg";

/** Matches the .info-popover__popover width rule (min(320px, …)). */
const POPOVER_WIDTH = 320;

/** The page's own height, not innerHeight: a phone reports a taller window for a moment while a popover is wider than the screen. */
const windowHeight = () => document.documentElement.clientHeight;

interface Props {
  /** Accessible label for the icon button. */
  label: string;
  /** Popover content. */
  children: ReactNode;
  /** Which edge the popover aligns to (default "left"); use "right" near a container's right edge to avoid clipping. */
  align?: "left" | "right";
  /** Vertical direction the popover opens (default "down"); use "up" near a container's bottom edge to avoid clipping. */
  direction?: "up" | "down";
  /** "absolute" (default): positioned in the icon's container. "fixed": positioned against the viewport (for scroll containers). */
  strategy?: "absolute" | "fixed";
  /**
   * components/tooltip.md — Sizes. "md" (default): one or two sentences, a 320px card. "sm": "very short labels"
   * ("Copy address", "Estimated", "Unclaimed fees") — the same card, only as wide as its text.
   */
  size?: "sm" | "md";
}

export default function InfoPopover({ label, children, align = "left", direction = "down", strategy = "absolute", size = "md" }: Props) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [fixedPos, setFixedPos] = useState<{ top: number; bottom: number; left: number } | null>(null);
  const prefersUp = strategy === "absolute" && direction === "up";
  const [up, setUp] = useState(prefersUp);
  /** "absolute" only: how far the popover is moved sideways to stay inside the window (0 where it fits, as on a desktop). */
  const [shiftX, setShiftX] = useState(0);
  const popoverId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  // A TAP (2026-12-28): a phone sends hover and focus just before the click, so the click found the popover open and
  // closed it at once. What counts is whether it was open when the finger came down.
  const openAtPress = useRef<boolean | null>(null);

  // A touch elsewhere closes it: some phones give the icon no focus to lose and send no mouse-leave.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open]);

  // Runs when the popover is drawn, before it is seen: its height is known only then. Read from the icon, not from where
  // the popover stands, so running again gives the same answer.
  const placePopover = (popover: HTMLDivElement | null) => {
    if (!popover || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    setUp(popoverOpensUp({ prefersUp, iconTop: r.top, iconBottom: r.bottom, popoverHeight: popover.offsetHeight, windowHeight: windowHeight() }));
    const root = rootRef.current?.getBoundingClientRect();
    if (strategy !== "absolute" || !root) return;
    const left = align === "right" ? root.right - popover.offsetWidth : root.left;
    const most = document.documentElement.clientWidth - popover.offsetWidth - VIEWPORT_MARGIN;
    setShiftX(Math.round(Math.max(VIEWPORT_MARGIN, Math.min(left, most)) - left));
  };

  const openPopover = () => {
    if (strategy === "fixed" && buttonRef.current) {
      const r = buttonRef.current.getBoundingClientRect();
      const sides = { top: r.bottom + POPOVER_ICON_GAP, bottom: windowHeight() - r.top + POPOVER_ICON_GAP };
      if (size === "sm") {
        // Centered under the icon by its OWN width (it fits its text): the icon's center, shifted back by half.
        setFixedPos({ ...sides, left: r.left + r.width / 2 });
        setOpen(true);
        return;
      }
      const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * VIEWPORT_MARGIN);
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, r.left + r.width / 2 - width / 2),
        window.innerWidth - width - VIEWPORT_MARGIN,
      );
      setFixedPos({ ...sides, left });
    }
    setOpen(true);
  };

  return (
    <div
      ref={rootRef}
      className="info-popover"
      onMouseEnter={openPopover}
      onMouseLeave={() => setOpen(false)}
      onFocus={openPopover}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="info-popover__button"
        aria-label={label}
        aria-describedby={popoverId}
        aria-expanded={open}
        onPointerDown={() => { openAtPress.current = open; }}
        onClick={() => {
          const wasOpen = openAtPress.current ?? open;
          openAtPress.current = null;
          if (wasOpen) setOpen(false);
          else openPopover();
        }}
      >
        <img src={infoIconUrl} alt="" width={16} height={16} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={placePopover}
          role="tooltip"
          id={popoverId}
          className={`info-popover__popover${size === "sm" ? " info-popover__popover--sm" : ""}${align === "right" ? " info-popover__popover--right" : ""}${up ? " info-popover__popover--up" : ""}`}
          style={strategy === "fixed" && fixedPos ? { position: "fixed", top: up ? "auto" : fixedPos.top, bottom: up ? fixedPos.bottom : "auto", left: fixedPos.left, right: "auto", ...(size === "sm" ? { transform: "translateX(-50%)" } : {}) } : shiftX !== 0 ? { transform: `translateX(${shiftX}px)` } : undefined}
        >
          {children}
        </div>
      )}
    </div>
  );
}
