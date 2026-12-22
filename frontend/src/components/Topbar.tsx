import { ChevronRight, Menu } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export interface Crumb {
  label: string;
  to?: string;
}

interface TopbarProps {
  crumbs: Crumb[];
  right?: ReactNode;
  onMenuClick: () => void;
}

/**
 * Breadcrumb bar ("Admin › Payments"). The page itself carries the big
 * title, so the two never repeat each other.
 */
export function Topbar({ crumbs, right, onMenuClick }: TopbarProps) {
  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex min-w-0 items-center gap-1.5 text-[0.95rem]">
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1;
              return (
                <li
                  key={`${crumb.label}-${index}`}
                  // Phones show just the current page; wider screens the full trail.
                  className={`min-w-0 items-center gap-1.5 ${last ? "flex" : "hidden sm:flex"}`}
                >
                  {index > 0 && (
                    <ChevronRight className="hidden h-4 w-4 flex-shrink-0 text-slate-300 sm:block" aria-hidden />
                  )}
                  {crumb.to && !last ? (
                    <Link
                      to={crumb.to}
                      className="truncate text-slate-500 transition-colors hover:text-brand-700"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      className={`truncate ${last ? "font-semibold text-ink" : "text-slate-500"}`}
                      aria-current={last ? "page" : undefined}
                    >
                      {crumb.label}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
      {right}
    </header>
  );
}
