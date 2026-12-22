import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { LayoutDashboard, Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useBusinessName } from "../context/SiteSettingsContext";
import { BrandLogo } from "./BrandLogo";
import { NotificationBell } from "./notifications/NotificationBell";
import { VisitorProfileMenu } from "./VisitorProfileMenu";

const links = [
  { to: "/", label: "Home" },
  { to: "/rooms", label: "Rooms" },
  { to: "/location", label: "Location" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
  { to: "/ai-assistant", label: "AI Assistant" },
];

export function Navbar() {
  const { user } = useAuth();
  const businessName = useBusinessName();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `relative text-sm font-medium transition-colors duration-200 after:absolute after:-bottom-1 after:left-0 after:h-0.5 after:w-full after:origin-left after:scale-x-0 after:rounded-full after:bg-brand-600 after:transition-transform after:duration-300 hover:text-brand-800 hover:after:scale-x-100 ${
      isActive ? "text-brand-800 after:scale-x-100" : "text-slate-600"
    }`;

  const dashboardTo = user?.role === "admin" ? "/admin" : user?.role === "client" ? "/client" : null;

  return (
    <header className="sticky top-0 z-50 border-b border-brand-100/80 bg-sand/85 backdrop-blur-md">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
        <BrandLogo to="/" size="md" subtitle={businessName} onClick={() => setOpen(false)} className="min-w-0 max-w-[62vw] sm:max-w-xs" />

        <div className="hidden items-center gap-4 lg:gap-6 md:flex">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === "/"} className={linkClass}>
              {link.label}
            </NavLink>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {dashboardTo && (
            <NavLink
              to={dashboardTo}
              className="hidden items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-700 hover:shadow-md active:translate-y-0 md:inline-flex"
            >
              <LayoutDashboard size={16} strokeWidth={2.25} />
              Dashboard
            </NavLink>
          )}

          {user && <NotificationBell />}

          {user ? (
            <VisitorProfileMenu />
          ) : (
            <NavLink
              to="/login"
              className="hidden rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-brand-700 hover:shadow-md active:translate-y-0 md:inline-flex"
            >
              Login
            </NavLink>
          )}

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border border-brand-200 bg-white/70 p-2 text-brand-800 transition-colors hover:bg-brand-50 md:hidden"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={20} strokeWidth={2} /> : <Menu size={20} strokeWidth={2} />}
          </button>
        </div>
      </nav>

      <div
        className={`overflow-hidden border-t border-brand-100 bg-sand/95 backdrop-blur-md transition-all duration-300 md:hidden ${
          open ? "max-h-[28rem] opacity-100" : "max-h-0 border-t-0 opacity-0"
        }`}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-5 py-3 sm:px-6">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === "/"}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-brand-100 text-brand-800"
                    : "text-slate-700 hover:bg-brand-50 hover:text-brand-800"
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
          {dashboardTo && (
            <NavLink
              to={dashboardTo}
              onClick={() => setOpen(false)}
              className="mt-1 inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
            >
              <LayoutDashboard size={16} />
              Dashboard
            </NavLink>
          )}
          {!user && (
            <NavLink
              to="/login"
              onClick={() => setOpen(false)}
              className="mt-1 rounded-lg bg-brand-600 px-3 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-brand-700"
            >
              Login
            </NavLink>
          )}
        </div>
      </div>
    </header>
  );
}
