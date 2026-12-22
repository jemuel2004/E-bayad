import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { acquireModalLock, isTopModal, releaseModalLock } from "../utils/modalLock";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** When false, clicking the dimmed backdrop does not close (default true). */
  closeOnBackdrop?: boolean;
}

const SIZE_CLASSES: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
};

/**
 * App-wide modal. Portaled to document.body so it always covers the sidebar,
 * topbar, and page — fixed children inside transformed parents (PageFade)
 * cannot escape those stacking contexts.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = "md",
  closeOnBackdrop = true,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  // Keep rendering briefly after `open` turns false so the dialog can fade out.
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const shown = useRef({ title, children, footer });
  if (open) shown.current = { title, children, footer };
  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 170);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const onEscape = () => onCloseRef.current();
    acquireModalLock(onEscape);

    const frame = window.requestAnimationFrame(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      focusable?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab" || !panelRef.current) return;
      if (!isTopModal(onEscape)) return;

      const focusable = [
        ...panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null || el === document.activeElement);

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown, true);
      releaseModalLock(onEscape);
      previouslyFocused.current?.focus?.();
    };
  }, [open]);

  if (!rendered || typeof document === "undefined") return null;
  const view = open ? { title, children, footer } : shown.current;

  return createPortal(
    <div
      className={`modal-root fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 ${closing ? "modal-closing pointer-events-none" : ""}`}
      role="presentation"
    >
      <div
        className="modal-backdrop absolute inset-0 bg-ink/50 backdrop-blur-[2px] transition-opacity"
        aria-hidden
        onClick={closeOnBackdrop ? onClose : undefined}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`modal-panel relative flex max-h-[min(90vh,52rem)] w-full ${SIZE_CLASSES[size]} flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-brand-100/80`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 id={titleId} className="font-display text-lg font-semibold text-ink">
            {view.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">{view.children}</div>
        {view.footer && (
          <div className="flex flex-shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-4 sm:gap-3 sm:px-6">
            {view.footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
