import { CheckCircle2, type LucideIcon } from "lucide-react";
import { useEffect, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Button } from "../Button";

export function SectionIntro({
  icon: Icon,
  title,
  description,
  tone = "bg-brand-50 text-brand-700",
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  tone?: string;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className={`inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
        <p className="mt-0.5 text-[0.95rem] text-slate-500">{description}</p>
      </div>
    </div>
  );
}

export function Panel({
  title,
  description,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 ${className}`}>
      {title && (
        <header className="mb-5">
          <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-slate-400 transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

export function Field({
  label,
  hint,
  error,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span>
      <input {...props} className={`${inputClass} ${error ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100" : ""}`} />
      {error ? (
        <span className="mt-1 block text-sm text-rose-600">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-sm text-slate-500">{hint}</span>
      )}
    </label>
  );
}

export function TextArea({
  label,
  hint,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span>
      <textarea {...props} className={`${inputClass} resize-y`} />
      {hint && <span className="mt-1 block text-sm text-slate-500">{hint}</span>}
    </label>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3.5 transition-colors hover:bg-slate-50">
      <span>
        <span className="block text-[0.95rem] font-semibold text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-sm text-slate-500">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex flex-shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-7 w-12 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-600 peer-focus-visible:ring-4 peer-focus-visible:ring-brand-100" />
        <span className="absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

/**
 * Sticky save bar that only appears when something changed, so it's always
 * obvious whether there's anything left to save.
 */
export function SaveBar({
  dirty,
  saving,
  savedAt,
  error,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  savedAt: number | null;
  error: string | null;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const [showSaved, setShowSaved] = useState(false);
  useEffect(() => {
    if (!savedAt) return;
    setShowSaved(true);
    const id = window.setTimeout(() => setShowSaved(false), 3500);
    return () => window.clearTimeout(id);
  }, [savedAt]);

  if (!dirty && !showSaved && !error) return null;

  return (
    <div className="sticky bottom-4 z-20 mt-6">
      <div
        className={`flex flex-col gap-3 rounded-2xl px-4 py-3 shadow-xl ring-1 sm:flex-row sm:items-center sm:justify-between ${
          error ? "bg-rose-50 ring-rose-200" : dirty ? "bg-ink text-white ring-black/10" : "bg-emerald-50 ring-emerald-200"
        }`}
        role="status"
      >
        <p className={`text-[0.95rem] font-medium ${error ? "text-rose-700" : dirty ? "text-white" : "text-emerald-800"}`}>
          {error ? (
            error
          ) : dirty ? (
            "You have unsaved changes."
          ) : (
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5" /> Changes saved.
            </span>
          )}
        </p>
        {(dirty || error) && (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onDiscard}
              disabled={saving}
              className={dirty && !error ? "border-white/20! bg-white/10! text-white! hover:bg-white/20!" : ""}
            >
              Discard
            </Button>
            <Button type="button" onClick={onSave} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Form state for one settings section: original, draft, dirty, save. */
export function useSettingsForm<T>(load: () => Promise<T>, save: (value: T) => Promise<T>) {
  const [original, setOriginal] = useState<T | null>(null);
  const [draft, setDraft] = useState<T | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((value) => {
        if (cancelled) return;
        setOriginal(value);
        setDraft(value);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirty = original !== null && draft !== null && JSON.stringify(original) !== JSON.stringify(draft);

  function update(patch: Partial<T>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setError(null);
  }

  async function submit(getMessage: (err: unknown) => string) {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await save(draft);
      setOriginal(saved);
      setDraft(saved);
      setSavedAt(Date.now());
    } catch (err) {
      setError(getMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return {
    original,
    draft,
    setOriginal,
    setDraft,
    update,
    dirty,
    saving,
    savedAt,
    error,
    loadError,
    submit,
    discard: () => {
      setDraft(original);
      setError(null);
    },
  };
}
