/**
 * ModalActionsFooter — the Review modal's sticky action row: a dismissive
 * secondary button ("Cancel") plus ONE primary action.
 *
 * The primary action is an explicit variant, never a boolean soup:
 *  - `external-link` — a READ-ONLY handoff to a provider/protocol page. Renders
 *    as an anchor with the external-link icon; the ariaLabel must state the
 *    no-transaction guarantee (the copy differs per family, so the caller owns
 *    the exact sentence).
 *  - `button` — an in-app action (e.g. acknowledging an observation). No icon.
 *
 * This footer never executes a transaction, requests a signature, or moves
 * funds — an external link only opens the provider's own page.
 */
import ButtonIcon from "./ButtonIcon";
import RowActionsMenu, { type RowMenuItem } from "./RowActionsMenu";
import externalLinkUrl from "../../../assets/icons/ui/external-link.svg";

export type ModalPrimaryAction =
  | {
      kind: "external-link";
      label: string;
      href: string;
      /** Full accessible sentence incl. the new-tab + no-transaction guarantee. */
      ariaLabel: string;
      /** Open in a new tab (rel=noopener). Callers pass their contract's flag. */
      newTab?: boolean;
    }
  | {
      kind: "button";
      label: string;
      onClick: () => void;
      ariaLabel?: string;
      /**
       * Pressed, and what it starts is being prepared: the same button, same place, same label — now spinning and
       * not pressable twice (the swap footer's busy button). `busyStatus` is read to screen readers.
       */
      busy?: boolean;
      busyStatus?: string;
    }
  /** The primary button opens a short menu of choices (Dismiss → for how long). */
  | {
      kind: "menu";
      label: string;
      ariaLabel: string;
      items: RowMenuItem[];
    };

/**
 * The secondary slot is USUALLY a dismissal, and occasionally a read-only link — a finished
 * swap offers "View on Solscan" there, beside a Done that is the primary action. Same
 * no-transaction guarantee as the primary external link: it opens a block explorer, nothing
 * more. Expressed as a variant rather than another boolean for the same reason the primary is.
 */
export type ModalSecondaryAction =
  | { kind: "button"; label: string; onClick: () => void }
  | { kind: "external-link"; label: string; href: string; ariaLabel: string; newTab?: boolean }
  /** A short menu of choices in the secondary slot (an LST exit card's Keep → for how long, 2026-12-11). */
  | { kind: "menu"; label: string; ariaLabel: string; items: RowMenuItem[]; disabled?: boolean };

interface Props {
  /** Secondary (dismissive) action label. Ignored when `secondary` is given. */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** The secondary slot as an explicit variant, for the cases a plain dismissal does not fit. */
  secondary?: ModalSecondaryAction;
  primary: ModalPrimaryAction;
  /** Shown at the footer's left, opposite the buttons — e.g. the total of what is selected. */
  lead?: React.ReactNode;
}

export default function ModalActionsFooter({ secondaryLabel = "Cancel", onSecondary, secondary, primary, lead }: Props) {
  const secondaryAction: ModalSecondaryAction =
    secondary ?? { kind: "button", label: secondaryLabel, onClick: onSecondary ?? (() => {}) };
  return (
    <div className="review-modal__footer review-modal__footer--actions">
      {lead != null && <div className="review-modal__footer-lead">{lead}</div>}
      {secondaryAction.kind === "menu" ? (
        <RowActionsMenu label={secondaryAction.ariaLabel} items={secondaryAction.items} disabled={secondaryAction.disabled === true} trigger={{ text: secondaryAction.label, className: "review-modal__tertiary-action" }} />
      ) : secondaryAction.kind === "external-link" ? (
        <a
          className="review-modal__tertiary-action review-modal__tertiary-action--link"
          href={secondaryAction.href}
          {...(secondaryAction.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          aria-label={secondaryAction.ariaLabel}
        >
          <span>{secondaryAction.label}</span>
          <ButtonIcon src={externalLinkUrl} />
        </a>
      ) : (
        <button type="button" className="review-modal__tertiary-action" onClick={secondaryAction.onClick}>
          {secondaryAction.label}
        </button>
      )}
      {primary.kind === "external-link" ? (
        <a
          className="review-modal__primary-action"
          href={primary.href}
          {...(primary.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          aria-label={primary.ariaLabel}
        >
          <span>{primary.label}</span>
          <ButtonIcon src={externalLinkUrl} />
        </a>
      ) : primary.kind === "menu" ? (
        <RowActionsMenu label={primary.ariaLabel} items={primary.items} trigger={{ text: primary.label, className: "review-modal__primary-action" }} />
      ) : primary.busy === true ? (
        <button
          type="button"
          className="review-modal__primary-action review-modal__primary-action--busy cta-hold"
          aria-disabled="true"
          onClick={(e) => e.preventDefault()}
        >
          {/* The label stays, invisible, so the button keeps its size and the footer does not move. */}
          <span className="cta-hold__label" aria-hidden="true">{primary.label}</span>
          <span className="swap-confirm__spinner cta-hold__spinner" aria-hidden="true" />
          {primary.busyStatus ? <span role="status" aria-live="polite" className="sr-only">{primary.busyStatus}</span> : null}
        </button>
      ) : (
        <button
          type="button"
          className="review-modal__primary-action"
          onClick={primary.onClick}
          {...(primary.ariaLabel ? { "aria-label": primary.ariaLabel } : {})}
        >
          <span>{primary.label}</span>
        </button>
      )}
    </div>
  );
}
