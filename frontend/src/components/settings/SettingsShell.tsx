import { ChevronLeft, ChevronRight, Settings as SettingsIcon, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";

export interface SettingsNavItem {
  to: string; // relative, e.g. "profile"
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Tailwind classes for the icon tile, e.g. "bg-amber-50 text-amber-600". */
  tone: string;
}

export interface SettingsNavGroup {
  label: string;
  items: SettingsNavItem[];
}

interface SettingsShellProps {
  basePath: string;
  description: string;
  groups: SettingsNavGroup[];
}

function useIsDesktop(): boolean {
  const query = "(min-width: 1024px)";
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : true,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return matches;
}

/** Index route: on desktop open the first section; on phones show the menu. */
export function SettingsIndex({ first }: { first: string }) {
  const isDesktop = useIsDesktop();
  return isDesktop ? <Navigate to={first} replace /> : null;
}

/**
 * Two-pane settings: grouped section menu on the left, only the chosen
 * section on the right. Nothing is shown all at once.
 */
export function SettingsShell({ basePath, description, groups }: SettingsShellProps) {
  const { pathname } = useLocation();
  const onIndex = pathname === basePath || pathname === `${basePath}/`;
  const current = groups
    .flatMap((g) => g.items)
    .find((item) => pathname.startsWith(`${basePath}/${item.to}`));

  return (
    <div>
      <div className="mb-7 flex items-center gap-4">
        <span className="inline-flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-600 to-slate-800 text-white shadow-lg shadow-slate-900/20">
          <SettingsIcon className="h-7 w-7" strokeWidth={1.75} aria-hidden />
        </span>
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Settings</h1>
          <p className="mt-0.5 text-[0.95rem] text-slate-500">{description}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start">
        <nav
          aria-label="Settings sections"
          className={`rounded-3xl border border-slate-200/80 bg-white p-3 shadow-sm lg:sticky lg:top-24 ${onIndex ? "block" : "hidden lg:block"}`}
        >
          {groups.map((group) => (
            <div key={group.label} className="mb-2 last:mb-0">
              <p className="px-3 pb-2 pt-3 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-slate-400">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={`${basePath}/${item.to}`}
                        className={({ isActive }) =>
                          `group flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition-all ${
                            isActive
                              ? "border-brand-200 bg-brand-50/70 shadow-sm"
                              : "border-transparent hover:bg-slate-50"
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span
                              className={`inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${
                                isActive ? "bg-brand-600 text-white" : item.tone
                              }`}
                            >
                              <Icon className="h-5 w-5" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate text-[0.95rem] font-semibold ${isActive ? "text-brand-900" : "text-ink"}`}>
                                {item.label}
                              </span>
                              <span className="block truncate text-sm text-slate-500">{item.hint}</span>
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 flex-shrink-0 transition-transform ${isActive ? "text-brand-600" : "text-slate-300 group-hover:translate-x-0.5"}`}
                              aria-hidden
                            />
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={`min-w-0 ${onIndex ? "hidden lg:block" : "block"}`}>
          {!onIndex && (
            <Link
              to={basePath}
              className="mb-4 inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50 lg:hidden"
            >
              <ChevronLeft className="h-4 w-4" /> All settings
            </Link>
          )}
          {current || !onIndex ? <Outlet /> : null}
        </div>
      </div>
    </div>
  );
}
