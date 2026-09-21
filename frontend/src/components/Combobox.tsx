import { X } from "lucide-react";
import { useId } from "react";

interface ComboboxProps {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}

/**
 * Editable combobox: click the native dropdown arrow to pick a predefined
 * suggestion, or type any custom value — the input is never overwritten out
 * from under the user. Built on the native <input list> + <datalist> pair
 * rather than a hand-rolled listbox, so keyboard navigation, open/close
 * behavior, and screen-reader semantics all come from the browser instead
 * of reimplemented (and potentially buggy) ARIA logic.
 */
export function Combobox({ label, options, value, onChange, placeholder, required }: ComboboxProps) {
  const inputId = useId();
  const listId = `${inputId}-options`;

  return (
    <label htmlFor={inputId} className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <div className="relative">
        <input
          id={inputId}
          list={listId}
          required={required}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-sm"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <datalist id={listId}>
        {options.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
    </label>
  );
}
