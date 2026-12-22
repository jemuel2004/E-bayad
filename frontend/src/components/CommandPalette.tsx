import { ArrowRight, CornerDownLeft, Search, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";

export interface CommandItem {
  id: string;
  label: string;
  /** Group heading, e.g. "Pages", "Quick actions", "Settings". */
  group: string;
  icon: LucideIcon;
  to: string;
  /** Extra words people might type ("bills", "tenants"…). */
  keywords?: string;
  hint?: string;
}

function score(item: CommandItem, query: string): number {
  if (!query) return 1;
  const hay = `${item.label} ${item.keywords ?? ""} ${item.group}`.toLowerCase();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const word of words) {
    const at = hay.indexOf(word);
    if (at < 0) return 0;
    total += at === 0 || hay[at - 1] === " " ? 3 : 1; // word starts count more
  }
  if (item.label.toLowerCase().startsWith(query.toLowerCase())) total += 5;
  return total;
}

/**
 * "Search or jump to…" (Ctrl/⌘ K): type a few letters to open any page or
 * common task. Arrow keys move, Enter opens, Esc closes.
 */
export function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: CommandItem[] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const results = useMemo(
    () =>
      items
        .map((item) => ({ item, s: score(item, query.trim()) }))
        .filter(({ s }) => s > 0)
        .sort((a, b) => b.s - a.s)
        .map(({ item }) => item)
        .slice(0, 12),
    [items, query],
  );

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const go = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    navigate(item.to);
  };

  // Keep the groups in first-appearance order.
  const groups: { name: string; entries: { item: CommandItem; index: number }[] }[] = [];
  results.forEach((item, index) => {
    let group = groups.find((g) => g.name === item.group);
    if (!group) {
      group = { name: item.group, entries: [] };
      groups.push(group);
    }
    group.entries.push({ item, index });
  });

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-start justify-center px-3 pt-[12vh]" role="presentation">
      <div className="absolute inset-0 bg-ink/45 backdrop-blur-sm modal-backdrop" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search pages and actions"
        className="modal-panel relative w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((i) => Math.min(i + 1, results.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            go(results[active]);
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="h-5 w-5 flex-shrink-0 text-slate-400" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages and actions…"
            aria-label="Search pages and actions"
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="hidden rounded-md border border-slate-200 px-1.5 py-0.5 text-[0.68rem] font-semibold text-slate-400 sm:block">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[min(26rem,60vh)] overflow-y-auto p-2 scroll-thin">
          {results.length === 0 && (
            <p className="px-3 py-10 text-center text-sm text-slate-500">
              Nothing matches "{query}". Try "payments", "rooms" or "settings".
            </p>
          )}
          {groups.map((group) => (
            <div key={group.name} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-slate-400">{group.name}</p>
              {group.entries.map(({ item, index }) => {
                const Icon = item.icon;
                const selected = index === active;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-index={index}
                    onMouseMove={() => setActive(index)}
                    onClick={() => go(item)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      selected ? "bg-brand-50 text-brand-900" : "text-slate-700"
                    }`}
                  >
                    <span
                      className={`inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                        selected ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.95rem] font-medium">{item.label}</span>
                      {item.hint && <span className="block truncate text-xs text-slate-500">{item.hint}</span>}
                    </span>
                    {selected ? (
                      <CornerDownLeft className="h-4 w-4 text-brand-600" aria-hidden />
                    ) : (
                      <ArrowRight className="h-4 w-4 text-slate-300" aria-hidden />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="hidden items-center gap-4 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[0.72rem] text-slate-500 sm:flex">
          <span>
            <kbd className="font-semibold">↑↓</kbd> move
          </span>
          <span>
            <kbd className="font-semibold">Enter</kbd> open
          </span>
          <span>
            <kbd className="font-semibold">[</kbd> collapse sidebar
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
