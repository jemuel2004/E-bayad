import { CalendarCheck, ChevronDown, LayoutDashboard, LogOut, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "./Avatar";
import { useAuth } from "../context/AuthContext";

/**
 * Public-site account menu. Adapts by role so admins can jump to the
 * dashboard, clients to their portal, and visitors to reservations.
 */
export function VisitorProfileMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  async function handleLogout() {
    setOpen(false);
    await logout();
    navigate("/");
  }

  if (!user) return null;

  const roleLabel =
    user.role === "admin" ? "Administrator" : user.role === "client" ? "Client" : "Visitor";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.name}`}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-sm font-medium text-slate-700 transition-all duration-200 hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <Avatar name={user.name} avatarUrl={user.avatar_url} size="sm" />
        <span className="hidden max-w-[10rem] truncate sm:inline">{user.name}</span>
        <ChevronDown
          className={`hidden h-4 w-4 flex-shrink-0 text-slate-400 transition-transform duration-200 sm:block ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-2 w-64 max-w-[calc(100vw-1.5rem)] animate-fade-up overflow-hidden rounded-xl border border-brand-100 bg-white py-1 shadow-lg"
        >
          <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
            <Avatar name={user.name} avatarUrl={user.avatar_url} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{roleLabel}</p>
            </div>
          </div>

          {user.role === "admin" && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate("/admin");
                }}
                className="flex w-full items-center gap-3 px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-brand-50 hover:text-brand-800"
              >
                <LayoutDashboard className="h-4 w-4 text-brand-600" aria-hidden="true" />
                Go to Dashboard
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate("/admin/settings");
                }}
                className="flex w-full items-center gap-3 px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Settings className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Settings
              </button>
            </>
          )}

          {user.role === "client" && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate("/client");
              }}
              className="flex w-full items-center gap-3 px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-brand-50 hover:text-brand-800"
            >
              <LayoutDashboard className="h-4 w-4 text-brand-600" aria-hidden="true" />
              Client Dashboard
            </button>
          )}

          {user.role === "visitor" && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate("/my-reservations");
              }}
              className="flex w-full items-center gap-3 px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50"
            >
              <CalendarCheck className="h-4 w-4 text-slate-400" aria-hidden="true" />
              My Reservations
            </button>
          )}

          <div className="my-1 border-t border-slate-100" />

          <button
            type="button"
            role="menuitem"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 px-4 py-2 text-sm text-slate-700 transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4 text-slate-400" aria-hidden="true" />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
