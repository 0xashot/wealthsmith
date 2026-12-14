/**
 * SearchField — the design system's search input (Vetting, Support; Ashot, 2026-12-14).
 * A Lucide search icon on the left, and our own clear button (Lucide x, design-system colours) while there is
 * text — the browser's built-in clear button is hidden. Escape clears too. Focus returns to the field after clearing.
 */
import { useRef } from "react";
import ButtonIcon from "./ButtonIcon";
import { SEARCH_CLEAR_LABEL } from "../state/approvedCopy";
import searchIconUrl from "../../../assets/icons/ui/search.svg";
import closeIconUrl from "../../../assets/icons/ui/close.svg";

interface Props {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}

export default function SearchField({ value, onChange, label, placeholder }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="search-field">
      <span className="search-field__icon">
        <ButtonIcon src={searchIconUrl} size={16} />
      </span>
      <input
        ref={inputRef}
        type="search"
        className={`goal-input search-field__input${value ? " search-field__input--filled" : ""}`}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) onChange("");
        }}
      />
      {value && (
        <button
          type="button"
          className="search-field__clear"
          aria-label={SEARCH_CLEAR_LABEL}
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
        >
          <ButtonIcon src={closeIconUrl} size={16} />
        </button>
      )}
    </div>
  );
}
