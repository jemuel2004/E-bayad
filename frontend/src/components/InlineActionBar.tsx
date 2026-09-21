import type { LucideIcon } from "lucide-react";

export interface RowAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  /** danger = destructive/irreversible (red). warning = sensitive but
   * reversible (amber). Anything else stays the neutral default theme
   * color — only ever applied to actions that are genuinely destructive or
   * sensitive, not decoration. */
  variant?: "danger" | "warning";
  disabled?: boolean;
  disabledReason?: string;
}

interface InlineActionBarProps {
  actions: RowAction[];
  ariaLabel: string;
}

const VARIANT_CLASSES: Record<"default" | "danger" | "warning", string> = {
  default: "text-slate-500 hover:bg-slate-100 hover:text-slate-700",
  warning: "text-amber-600 hover:bg-amber-50",
  danger: "text-red-600 hover:bg-red-50",
};

/**
 * Single shared row-action bar: every action as its own icon button in one
 * horizontal row (no overflow menu). Used anywhere a table row needs a
 * compact, one-click set of actions.
 */
export function InlineActionBar({ actions, ariaLabel }: InlineActionBarProps) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap items-center justify-center gap-1">
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            title={action.disabled ? (action.disabledReason ?? action.label) : action.label}
            aria-label={action.label}
            className={`flex h-8 w-8 flex-shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-40 ${
              VARIANT_CLASSES[action.variant ?? "default"]
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
