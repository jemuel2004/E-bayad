/** Shimmering placeholder rows shown while a table loads (instead of a spinner). */
export function TableSkeleton({ rows = 5, label = "Loading…" }: { rows?: number; label?: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-busy="true" role="status">
      <span className="sr-only">{label}</span>
      <div className="flex gap-10 border-b border-slate-100 bg-slate-50 px-5 py-3.5" aria-hidden>
        <div className="skeleton h-3 w-24" />
        <div className="skeleton hidden h-3 w-16 md:block" />
        <div className="skeleton hidden h-3 w-20 md:block" />
        <div className="skeleton ml-auto h-3 w-14" />
      </div>
      <div className="divide-y divide-slate-100" aria-hidden>
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex items-center gap-4 px-5 py-4" style={{ opacity: 1 - r * 0.13 }}>
            <div className="skeleton h-10 w-10 flex-shrink-0 rounded-full!" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton h-3.5" style={{ width: `${46 - (r % 3) * 8}%` }} />
              <div className="skeleton h-3" style={{ width: `${30 - (r % 2) * 6}%` }} />
            </div>
            <div className="skeleton hidden h-3.5 w-20 md:block" />
            <div className="skeleton hidden h-6 w-24 rounded-full! md:block" />
            <div className="skeleton h-9 w-20 rounded-xl!" />
          </div>
        ))}
      </div>
    </div>
  );
}
