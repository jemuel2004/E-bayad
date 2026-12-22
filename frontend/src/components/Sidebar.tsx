import { ChevronsLeft, Search, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { BrandLogo } from "./BrandLogo";

export interface SidebarLink {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Exact match only (for index routes like /admin). */
  end?: boolean;
  /** Key into the `badges` prop - shows a count pill when > 0. */
  badgeKey?: string;
}

export interface SidebarSection {
  label?: string;
  links: SidebarLink[];
}

interface SidebarProps {
  title: string;
  sections: SidebarSection[];
  badges?: Record<string, number>;
  footer?: (collapsed: boolean) => ReactNode;
  logoTo?: string;
  /** Mobile drawer state (below the lg breakpoint). */
  mobileOpen: boolean;
  onMobileClose: () => void;
  /** Opens the "jump to" search (Ctrl+K). */
  onSearch?: () => void;
}

const COLLAPSE_KEY = "ebayad:sidebar-collapsed";
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

function Badge({ count, collapsed }: { count: number; collapsed: boolean }) {
  if (count <= 0) return null;
  const label = count > 99 ? "99+" : String(count);
  if (collapsed) {
    return (
      <span className="absolute right-2 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
        {label}
      </span>
    );
  }
  return (
    <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-bold leading-none text-white shadow-sm shadow-rose-900/20">
      {label}
    </span>
  );
}

interface HoverInfo {
  label: string;
  count: number;
  rect: DOMRect;
}

function NavItems({
  sections,
  badges,
  collapsed,
  onNavigate,
  onHover,
}: {
  sections: SidebarSection[];
  badges: Record<string, number>;
  collapsed: boolean;
  onNavigate?: () => void;
  onHover?: (info: HoverInfo | null) => void;
}) {
  const navRef = useRef<HTMLElement>(null);
  const { pathname, search } = useLocation();
  const [indicator, setIndicator] = useState<{ top: number; height: number; ready: boolean }>({ top: 0, height: 0, ready: false });

  // The highlight slides to whichever link is active (like real dashboards).
  const measure = useCallback(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!nav || !active) {
      setIndicator((s) => ({ ...s, ready: false }));
      return;
    }
    // Position relative to the nav itself (links sit inside positioned sections).
    const top = active.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
    setIndicator({ top, height: active.offsetHeight, ready: true });
  }, []);

  useLayoutEffect(measure, [measure, pathname, search, collapsed, sections]);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <nav ref={navRef} className="scroll-thin relative flex flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden px-3 py-3" aria-label="Main">
      <span
        aria-hidden
        className={`pointer-events-none absolute left-3 right-3 z-0 rounded-xl bg-gradient-to-r from-brand-50 to-brand-50/40 ring-1 ring-brand-100 transition-[top,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          indicator.ready ? "opacity-100" : "opacity-0"
        }`}
        style={{ top: indicator.top, height: indicator.height }}
      >
        <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand-600" />
      </span>
      {sections.map((section, index) => (
        <div key={section.label ?? `section-${index}`} className="relative">
          {section.label && (
            <p
              className={`mb-1.5 overflow-hidden whitespace-nowrap px-3 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-slate-400 transition-all duration-200 ${
                collapsed ? "h-0 opacity-0" : "h-4 opacity-100"
              }`}
            >
              {section.label}
            </p>
          )}
          {section.label && collapsed && <div className="mx-auto mb-2 h-px w-6 bg-slate-200" />}
          <ul className="space-y-0.5">
            {section.links.map((link) => {
              const Icon = link.icon;
              const count = link.badgeKey ? badges[link.badgeKey] ?? 0 : 0;
              return (
                <li key={link.to}>
                  <NavLink
                    to={link.to}
                    end={link.end}
                    onClick={onNavigate}
                    aria-label={collapsed ? link.label : undefined}
                    onMouseEnter={(event) => collapsed && onHover?.({ label: link.label, count, rect: event.currentTarget.getBoundingClientRect() })}
                    onMouseLeave={() => onHover?.(null)}
                    onFocus={(event) => collapsed && onHover?.({ label: link.label, count, rect: event.currentTarget.getBoundingClientRect() })}
                    onBlur={() => onHover?.(null)}
                    className={({ isActive }) =>
                      `group relative z-10 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.95rem] font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                        isActive ? "text-brand-800" : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                      } ${collapsed ? "justify-center px-0" : ""}`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                            isActive ? "text-brand-700" : "text-slate-400 group-hover:text-slate-600"
                          }`}
                          strokeWidth={isActive ? 2.25 : 1.85}
                          aria-hidden="true"
                        />
                        <span
                          className={`truncate whitespace-nowrap transition-[opacity,width] duration-200 ${collapsed ? "sr-only" : ""} ${isActive ? "font-semibold" : ""}`}
                        >
                          {link.label}
                        </span>
                        <Badge count={count} collapsed={collapsed} />
                        {count > 0 && <span className="sr-only">({count} new)</span>}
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
  );
}

function SearchButton({ collapsed, onSearch }: { collapsed: boolean; onSearch?: () => void }) {
  if (!onSearch) return null;
  return (
    <div className="px-3 pt-3">
      <button
        type="button"
        onClick={onSearch}
        title={collapsed ? `Search (${isMac ? "⌘" : "Ctrl"} K)` : undefined}
        className={`group flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 text-left text-sm text-slate-500 transition-all duration-200 hover:border-brand-200 hover:bg-white hover:text-slate-700 hover:shadow-sm ${
          collapsed ? "justify-center px-0 py-2.5" : "px-3 py-2"
        }`}
      >
        <Search className="h-4 w-4 flex-shrink-0 text-slate-400 transition-colors group-hover:text-brand-600" aria-hidden />
        {!collapsed && (
          <>
            <span className="flex-1 truncate">Search or jump to…</span>
            <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[0.68rem] font-semibold text-slate-400">
              {isMac ? "⌘K" : "Ctrl K"}
            </kbd>
          </>
        )}
        {collapsed && <span className="sr-only">Search</span>}
      </button>
    </div>
  );
}

export function Sidebar({ title, sections, badges = {}, footer, logoTo = "/", mobileOpen, onMobileClose, onSearch }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const { pathname } = useLocation();
  const touchStart = useRef<number | null>(null);
  const [dragX, setDragX] = useState(0);
  const asideRef = useRef<HTMLElement>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  useEffect(() => setHover(null), [collapsed, pathname]);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      // Preference just won't be remembered.
    }
  }, [collapsed]);

  // "[" toggles the sidebar (as in Linear/Notion), unless you're typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (document.body.hasAttribute("data-modal-open")) return;
      setCollapsed((c) => !c);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    onMobileClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onMobileClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mobileOpen, onMobileClose]);

  return (
    <>
      {/* Desktop */}
      <aside
        ref={asideRef}
        className={`group/sidebar sticky top-0 z-50 hidden h-screen flex-shrink-0 flex-col border-r border-slate-200/80 bg-white transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:flex ${
          collapsed ? "w-[5rem]" : "w-[17.5rem]"
        }`}
      >
        <div className={`flex h-[4.75rem] flex-shrink-0 items-center border-b border-slate-100 ${collapsed ? "justify-center px-2" : "px-4"}`}>
          {collapsed ? (
            <BrandLogo to={logoTo} showWordmark={false} size="sm" />
          ) : (
            <BrandLogo to={logoTo} subtitle={title} size="sm" className="min-w-0" />
          )}
        </div>

        {/* Collapse handle on the sidebar's edge */}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={`${collapsed ? "Expand" : "Collapse"} sidebar  [`}
          className="absolute -right-3.5 top-[3.55rem] z-40 flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-md transition-all duration-200 hover:scale-110 hover:border-brand-300 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <ChevronsLeft className={`h-4 w-4 transition-transform duration-300 ${collapsed ? "rotate-180" : ""}`} />
        </button>

        <SearchButton collapsed={collapsed} onSearch={onSearch} />
        <NavItems sections={sections} badges={badges} collapsed={collapsed} onHover={setHover} />
        {footer && <div className="border-t border-slate-100 p-3">{footer(collapsed)}</div>}

        {/* Collapsed: the page name appears next to the icon you point at. */}
        {collapsed && hover && asideRef.current && (
          <span
            role="tooltip"
            className="pointer-events-none absolute left-full z-50 ml-3 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-xl chat-in"
            style={{ top: hover.rect.top - asideRef.current.getBoundingClientRect().top + hover.rect.height / 2 }}
          >
            {hover.label}
            {hover.count > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold">{hover.count}</span>}
          </span>
        )}
      </aside>

      {/* Mobile drawer - swipe left to close */}
      <div className={`fixed inset-0 z-[60] lg:hidden ${mobileOpen ? "" : "pointer-events-none"}`} aria-hidden={!mobileOpen}>
        <div
          className={`absolute inset-0 bg-ink/45 backdrop-blur-[2px] transition-opacity duration-300 ${mobileOpen ? "opacity-100" : "opacity-0"}`}
          onClick={onMobileClose}
        />
        <aside
          className={`absolute inset-y-0 left-0 flex w-[min(19.5rem,86vw)] flex-col bg-white shadow-2xl ${dragX ? "" : "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"} ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
          style={dragX ? { transform: `translateX(${dragX}px)` } : undefined}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          onTouchStart={(event) => {
            touchStart.current = event.touches[0].clientX;
          }}
          onTouchMove={(event) => {
            if (touchStart.current === null) return;
            setDragX(Math.min(0, event.touches[0].clientX - touchStart.current));
          }}
          onTouchEnd={() => {
            if (dragX < -70) onMobileClose();
            touchStart.current = null;
            setDragX(0);
          }}
        >
          <div className="flex h-[4.75rem] flex-shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4">
            <BrandLogo to={logoTo} subtitle={title} size="sm" className="min-w-0" />
            <button
              type="button"
              onClick={onMobileClose}
              aria-label="Close menu"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <SearchButton
            collapsed={false}
            onSearch={
              onSearch
                ? () => {
                    onMobileClose();
                    onSearch();
                  }
                : undefined
            }
          />
          <NavItems sections={sections} badges={badges} collapsed={false} onNavigate={onMobileClose} />
          {footer && <div className="border-t border-slate-100 p-3">{footer(false)}</div>}
        </aside>
      </div>
    </>
  );
}
