import { Check, Layers } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BASEMAPS, thumbnailUrl } from "../../config/basemaps";
import type { Basemap } from "../../services/siteSettingsService";

interface BasemapPickerProps {
  value: Basemap;
  onChange: (value: Basemap) => void;
  lat: number;
  lng: number;
  className?: string;
}

/** Google-Maps-style "Layers" button with real thumbnails of each style. */
export function BasemapPicker({ value, onChange, lat, lng, className = "" }: BasemapPickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = BASEMAPS.find((b) => b.id === value) ?? BASEMAPS[0];

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex items-center gap-2 rounded-2xl bg-white/95 py-1.5 pl-1.5 pr-3 text-sm font-semibold text-ink shadow-lg ring-1 ring-black/5 backdrop-blur transition hover:bg-white"
      >
        <img
          src={thumbnailUrl(active, lat, lng)}
          alt=""
          className="h-8 w-8 rounded-xl object-cover"
          loading="lazy"
        />
        <Layers className="h-4 w-4 text-slate-500" aria-hidden />
        {active.label}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Map style"
          className="absolute right-0 top-full z-[500] mt-2 w-[min(21rem,calc(100vw-2.5rem))] rounded-2xl bg-white p-3 shadow-2xl ring-1 ring-black/5"
        >
          <p className="mb-2 px-1 text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Map style</p>
          <div className="grid grid-cols-3 gap-2">
            {BASEMAPS.map((def) => {
              const selected = def.id === value;
              return (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => {
                    onChange(def.id);
                    setOpen(false);
                  }}
                  className={`group rounded-xl p-1 text-left transition ${selected ? "bg-brand-50 ring-2 ring-brand-500" : "hover:bg-slate-50"}`}
                  aria-pressed={selected}
                  title={def.description}
                >
                  <span className="relative block overflow-hidden rounded-lg">
                    <img
                      src={thumbnailUrl(def, lat, lng)}
                      alt=""
                      loading="lazy"
                      className="aspect-square w-full bg-slate-100 object-cover transition-transform group-hover:scale-105"
                    />
                    {selected && (
                      <span className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </span>
                  <span className={`mt-1 block truncate px-0.5 text-xs font-semibold ${selected ? "text-brand-800" : "text-slate-700"}`}>
                    {def.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
