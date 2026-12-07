/**
 * RowActionsMenu — a table row's "More" button and the menu of what can be done with that row.
 *
 * A Portfolio table shows what the wallet holds; acting on a row is not its primary purpose, so a row
 * carries no buttons of its own — one More button opens its available actions (Ashot, 2026-12-01).
 * It is the SAME button and popover as Smith AI's More menu (`.onboarding-undo.onboarding-more__btn`,
 * `.onboarding-menu`, `.onboarding-menu__item`), without the icons on the left of each item.
 *
 * The popover is placed against the VIEWPORT (position: fixed): the table scrolls inside its own
 * container, which would clip a popover anchored to the cell. It opens below the button, or above it
 * when there is no room below, and closes on Escape, on a press outside, and when anything scrolls or
 * the window resizes (its position would no longer be true).
 *
 * An item is either an in-app action (a button that opens a review — nothing is navigated to) or a
 * hand-off to a protocol's own page (a link that opens in a new tab; never a transaction).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import ButtonIcon from "./ButtonIcon";
import moreUrl from "../../../assets/icons/ui/more.svg";
import externalLinkUrl from "../../../assets/icons/ui/external-link.svg";

export type RowMenuItem =
  /**
   * `disabled`: shown, greyed, and does nothing — an action that exists for the row but cannot be used now.
   * `disabledReason`: why — a tooltip on hover and on keyboard focus (Ashot, 2026-12-05), beside the item.
   */
  | { kind: "button"; label: string; accessibleName?: string; onClick: () => void; disabled?: boolean; disabledReason?: string }
  | { kind: "external-link"; label: string; href: string; accessibleName: string; onOpen?: () => void };

interface Props {
  /** The More button's accessible name, naming the row: "More actions for SOL (Jupiter)". */
  label: string;
  items: RowMenuItem[];
  /** Nothing can be done with the row right now: the button is shown, greyed, and opens nothing. */
  disabled?: boolean;
  /**
   * A text button instead of the More icon (2026-12-07: Dismiss → 1 day / 1 week / 1 month / Forever). `className`
   * is the button's own look (e.g. the modal's primary action); the menu is the same.
   */
  trigger?: { text: string; className: string };
}

const GAP_PX = 8;
/** One item's height plus the popover's padding — only to decide between opening below and above. */
const estimatedHeight = (count: number) => count * 44 + 24;

export default function RowActionsMenu({ label, items, disabled = false, trigger }: Props) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top?: number; bottom?: number; right: number } | null>(null);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  // Where the popover goes: under the button, its right edge on the button's right edge.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) { setPlace(null); return; }
    const r = buttonRef.current.getBoundingClientRect();
    const right = Math.max(GAP_PX, window.innerWidth - r.right);
    const need = estimatedHeight(items.length) + GAP_PX;
    const roomBelow = window.innerHeight - r.bottom;
    setPlace(roomBelow >= need || r.top < need ? { top: r.bottom + GAP_PX, right } : { bottom: window.innerHeight - r.top + GAP_PX, right });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onMoved = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onMoved, true);
    window.addEventListener("resize", onMoved);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onMoved, true);
      window.removeEventListener("resize", onMoved);
    };
  }, [open]);

  // Keyboard: the first item takes focus when the menu opens (without scrolling anything).
  useEffect(() => {
    if (open && place) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [open, place]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    if (all.length === 0) return;
    e.preventDefault();
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus({ preventScroll: true });
  };

  return (
    <span
      className={trigger ? "onboarding-more" : "onboarding-more portfolio-table__more"}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); close(true); }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={trigger ? trigger.className : "onboarding-undo onboarding-more__btn"}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={(e) => { e.stopPropagation(); setOpen((was) => !was); }}
      >
        {trigger ? <span>{trigger.text}</span> : <ButtonIcon src={moreUrl} size={18} />}
      </button>
      {open && place && (
        <div
          ref={menuRef}
          className="onboarding-menu portfolio-table__menu"
          role="menu"
          style={{ position: "fixed", top: place.top ?? "auto", bottom: place.bottom ?? "auto", right: place.right, left: "auto" }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item) => item.kind === "external-link" ? (
            <a
              key={item.label}
              role="menuitem"
              className="onboarding-menu__item portfolio-table__menu-link"
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={item.accessibleName}
              onClick={() => { item.onOpen?.(); setOpen(false); }}
            >
              <span>{item.label}</span>
              {/* On the RIGHT: it says the item leaves the app. No item has an icon on its left. */}
              <ButtonIcon src={externalLinkUrl} size={16} />
            </a>
          ) : item.disabled && item.disabledReason ? (
            // The SAME item, with its reason in a tooltip beside it (on the left: the menu sits at the table's right edge).
            <DisabledItemWithReason key={item.label} label={item.label} accessibleName={item.accessibleName} reason={item.disabledReason} />
          ) : (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`onboarding-menu__item${item.disabled ? " onboarding-menu__item--disabled" : ""}`}
              {...(item.accessibleName ? { "aria-label": item.accessibleName } : {})}
              // aria-disabled, not disabled: it stays reachable with the arrow keys and is announced as unavailable.
              {...(item.disabled ? { "aria-disabled": true } : {})}
              onClick={() => { if (item.disabled) return; setOpen(false); item.onClick(); }}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/**
 * A disabled menu item that says why. `aria-disabled` (not `disabled`): it stays reachable with the arrow keys, so the
 * reason shows on keyboard focus as well as on hover, and `aria-describedby` reads it out.
 */
function DisabledItemWithReason({ label, accessibleName, reason }: { label: string; accessibleName?: string; reason: string }) {
  const tipId = useId();
  return (
    <span className="portfolio-table__menu-tip-wrap" role="none">
      <button
        type="button"
        role="menuitem"
        className="onboarding-menu__item onboarding-menu__item--disabled"
        {...(accessibleName ? { "aria-label": accessibleName } : {})}
        aria-disabled
        aria-describedby={tipId}
        onClick={(e) => e.preventDefault()}
      >
        <span>{label}</span>
      </button>
      <span className="portfolio-table__menu-tip" role="tooltip" id={tipId}>{reason}</span>
    </span>
  );
}
