import { ChevronsLeft, ChevronsRight, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { BrandLogo } from "./BrandLogo";

export interface SidebarLink {
  to: string;
  label: string;
  icon: LucideIcon;
}

interface SidebarProps {
  title: string;
  links: SidebarLink[];
  footer?: (collapsed: boolean) => React.ReactNode;
  /** Where the brand logo navigates — public site for admins browsing out */
  logoTo?: string;
}

export function Sidebar({ title, links, footer, logoTo = "/" }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`flex flex-shrink-0 flex-col border-r border-brand-100 bg-white transition-[width] duration-200 ${
        collapsed ? "w-[4.5rem]" : "w-64"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-brand-100 px-3 py-4">
        {collapsed ? (
          <BrandLogo to={logoTo} showWordmark={false} size="sm" className="mx-auto" />
        ) : (
          <BrandLogo to={logoTo} subtitle={title} size="sm" className="min-w-0" />
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-brand-50 hover:text-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
            collapsed ? "hidden" : ""
          }`}
        >
          <ChevronsLeft className="h-4 w-4" />
        </button>
      </div>

      {collapsed && (
        <div className="flex justify-center border-b border-brand-100 py-2">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-brand-50 hover:text-brand-700"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <NavLink
              key={link.to}
              to={link.to}
              end={
                link.to.endsWith("/dashboard") ||
                link.to.endsWith("admin") ||
                link.to.endsWith("client")
              }
              title={collapsed ? link.label : undefined}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                  isActive
                    ? "bg-brand-50 text-brand-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                } ${collapsed ? "justify-center" : ""}`
              }
            >
              <Icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              {!collapsed && <span className="truncate">{link.label}</span>}
              {collapsed && (
                <span className="pointer-events-none absolute left-full ml-2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  {link.label}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {footer && <div className="border-t border-brand-100 p-3">{footer(collapsed)}</div>}
    </aside>
  );
}
