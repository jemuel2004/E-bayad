import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
  leaving: boolean;
}

interface ToastApi {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DURATION = 4200;
const EXIT = 200;

const STYLE: Record<ToastKind, { icon: typeof CheckCircle2; tone: string; bar: string }> = {
  success: { icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50", bar: "bg-emerald-500" },
  error: { icon: AlertTriangle, tone: "text-rose-600 bg-rose-50", bar: "bg-rose-500" },
  info: { icon: Info, tone: "text-sky-600 bg-sky-50", bar: "bg-sky-500" },
};

function ToastCard({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(DURATION);
  const startedAt = useRef(Date.now());
  const { icon: Icon, tone, bar } = STYLE[toast.kind];

  useEffect(() => {
    if (paused || toast.leaving) return;
    startedAt.current = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - startedAt.current;
    };
  }, [paused, toast.leaving, toast.id, onDismiss]);

  return (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10 sm:w-[23rem] ${
        toast.leaving ? "action-toast-out" : "action-toast-in"
      }`}
    >
      <div className="flex items-start gap-3 p-3.5 pr-10">
        <span className={`inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${tone}`}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 pt-0.5">
          <p className="text-[0.92rem] font-semibold leading-snug text-ink">{toast.title}</p>
          {toast.description && <p className="mt-0.5 text-sm leading-snug text-slate-500">{toast.description}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss"
        className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <X className="h-4 w-4" />
      </button>
      <span
        aria-hidden
        className={`absolute bottom-0 left-0 h-0.5 ${bar} toast-timer`}
        style={{ animationDuration: `${DURATION}ms`, animationPlayState: paused ? "paused" : "running" }}
      />
    </div>
  );
}

/**
 * App-wide "Saved" / "Deleted" / "Couldn't save" pop-ups (top-right on
 * computers, top of the screen on phones). Above dialogs, so feedback from a
 * modal is visible too.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), EXIT);
  }, []);

  const show = useCallback((kind: ToastKind, title: string, description?: string) => {
    const id = nextId.current++;
    setToasts((list) => [...list.filter((t) => !(t.title === title && !t.leaving)).slice(-3), { id, kind, title, description, leaving: false }]);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (title, description) => show("success", title, description),
      error: (title, description) => show("error", title, description),
      info: (title, description) => show("info", title, description),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {typeof document !== "undefined" &&
        createPortal(
          <div
            aria-live="polite"
            className="pointer-events-none fixed inset-x-3 top-3 z-[120] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-5 sm:top-20 sm:items-end"
          >
            {toasts.map((toast) => (
              <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
            ))}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
