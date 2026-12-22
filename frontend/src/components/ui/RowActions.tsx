import { MoreHorizontal, MoreVertical, type LucideIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type ButtonVariant = "primary" | "secondary" | "danger";

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-600 text-white shadow-sm hover:bg-brand-700 focus-visible:outline-brand-600",
  secondary:
    "border border-slate-300 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-800 focus-visible:outline-brand-600",
  danger:
    "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 focus-visible:outline-rose-600",
};

interface ActionButtonProps {
  children: ReactNode;
  onClick: () => void;
  variant?: ButtonVariant;
  icon?: LucideIcon;
  disabled?: boolean;
  title?: string;
  className?: string;
}

/** A row action with a real text label (and an optional icon). */
export function ActionButton({
  children,
  onClick,
  variant = "secondary",
  icon: Icon,
  disabled,
  title,
  className = "",
}: ActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON_STYLES[variant]} ${className}`}
    >
      {Icon && <Icon className="h-4 w-4" aria-hidden />}
      {children}
    </button>
  );
}

export interface MenuAction {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Small text under the label - e.g. why it's unavailable. */
  hint?: string;
}

export type MenuEntry = MenuAction | { section: string } | "divider";

const MENU_WIDTH = 256;

function isAction(entry: MenuEntry): entry is MenuAction {
  return typeof entry === "object" && "label" in entry;
}

interface MoreMenuProps {
  entries: MenuEntry[];
  /** Screen-reader label, e.g. "More actions for Maria Santos". */
  ariaLabel: string;
  label?: string;
  /** "icon" is a compact round ⋯ button (e.g. on a notification row). */
  appearance?: "button" | "icon";
  className?: string;
}

/**
 * The "More" (⋮) dropdown for secondary row actions. Rendered in a portal
 * with fixed positioning so a scrolling table can't clip it; flips upward
 * near the bottom of the screen and stays inside the viewport on phones.
 */
export function MoreMenu({ entries, ariaLabel, label = "More", appearance = "button", className = "" }: MoreMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const openedByKeyboard = useRef(false);

  const close = useCallback((refocus = false) => {
    setOpen(false);
    setPosition(null);
    if (refocus) buttonRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !menuRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuHeight = menuRef.current.offsetHeight;
    const margin = 8;
    const left = Math.min(
      Math.max(margin, rect.right - MENU_WIDTH),
      window.innerWidth - MENU_WIDTH - margin,
    );
    const fitsBelow = rect.bottom + 6 + menuHeight <= window.innerHeight - margin;
    const top = fitsBelow
      ? rect.bottom + 6
      : Math.max(margin, rect.top - 6 - menuHeight);
    setPosition({ top, left });
    if (openedByKeyboard.current) {
      menuRef.current.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    };
    const onViewportChange = (event: Event) => {
      if (event.type === "scroll" && menuRef.current?.contains(event.target as Node)) return;
      close();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, close]);

  function onMenuKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Tab") return;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? [],
    );
    if (!items.length) return;
    if (event.key === "Tab") {
      close();
      return;
    }
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "ArrowDown"
        ? items[(index + 1) % items.length]
        : items[(index - 1 + items.length) % items.length];
    next.focus();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={(event) => {
          // The row behind may itself be clickable (a notification opens its link).
          event.stopPropagation();
          openedByKeyboard.current = false;
          setOpen((v) => !v);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            openedByKeyboard.current = true;
          }
        }}
        className={
          appearance === "icon"
            ? `inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${open ? "bg-slate-100" : ""} ${className}`
            : `inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                open
                  ? "border-brand-300 bg-brand-50 text-brand-800"
                  : "border-slate-300 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/60"
              } ${className}`
        }
      >
        {appearance === "icon" ? (
          <MoreHorizontal className="h-5 w-5" aria-hidden />
        ) : (
          <>
            <MoreVertical className="h-4 w-4" aria-hidden />
            {label}
          </>
        )}
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            data-floating-menu=""
            onKeyDown={onMenuKeyDown}
            // React events bubble out of portals to the owner's ancestors;
            // a click here must not also "click" the row behind the menu.
            onClick={(event) => event.stopPropagation()}
            style={{
              position: "fixed",
              top: position?.top ?? -9999,
              left: position?.left ?? -9999,
              width: MENU_WIDTH,
              visibility: position ? "visible" : "hidden",
            }}
            className="z-[90] max-h-[min(40rem,calc(100dvh-1rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white py-1.5 shadow-2xl scroll-thin"
          >
            {entries.map((entry, index) => {
              if (entry === "divider") {
                return <div key={`d-${index}`} className="my-1.5 h-px bg-slate-100" role="separator" />;
              }
              if (!isAction(entry)) {
                return (
                  <p
                    key={`s-${entry.section}`}
                    className="px-4 pb-1 pt-2 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-slate-400"
                  >
                    {entry.section}
                  </p>
                );
              }
              const Icon = entry.icon;
              return (
                <button
                  key={entry.label}
                  type="button"
                  role="menuitem"
                  disabled={entry.disabled}
                  onClick={() => {
                    close();
                    entry.onClick();
                  }}
                  className={`flex w-full items-start gap-3 px-4 py-2.5 text-left text-[0.95rem] transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                    entry.danger
                      ? "text-rose-700 hover:bg-rose-50 focus:bg-rose-50"
                      : "text-slate-700 hover:bg-slate-50 focus:bg-slate-50"
                  }`}
                >
                  {Icon && (
                    <Icon
                      className={`mt-0.5 h-4 w-4 flex-shrink-0 ${entry.danger ? "text-rose-500" : "text-slate-400"}`}
                      aria-hidden
                    />
                  )}
                  <span className="min-w-0">
                    <span className="block font-medium">{entry.label}</span>
                    {entry.hint && <span className="block text-xs text-slate-500">{entry.hint}</span>}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Row action layout: visible buttons + the More menu, aligned right. */
export function RowActions({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-end gap-2">{children}</div>;
}
