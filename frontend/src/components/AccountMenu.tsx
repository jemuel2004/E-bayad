import { ChevronDown, Globe, LogOut, Settings as SettingsIcon, Type } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { TEXT_SIZE_OPTIONS, useTextSize } from "../utils/textSize";
import { Avatar } from "./Avatar";

interface AccountMenuProps {
  onLogoutClick: () => void;
}

/** Topbar account menu for both the admin and the client portal. */
export function AccountMenu({ onLogoutClick }: AccountMenuProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [textSize, setTextSize] = useTextSize();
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

  if (!user) return null;

  const isAdmin = user.role === "admin";
  const settingsPath = isAdmin ? "/admin/settings" : "/client/settings";

  const itemClass =
    "flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-700 transition-colors hover:bg-brand-50 hover:text-brand-800";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.name}`}
        className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 text-left transition-colors hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <Avatar name={user.name} avatarUrl={user.avatar_url} size="md" />
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-[11rem] truncate text-sm font-semibold text-ink">
            {user.name}
          </span>
          <span className="block text-xs text-slate-500">
            {isAdmin ? "Administrator" : "Tenant"}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 flex-shrink-0 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)] animate-fade-up overflow-hidden rounded-2xl border border-brand-100 bg-white py-1 shadow-xl"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>

          <button type="button" role="menuitem" onClick={() => navigate(settingsPath)} className={itemClass}>
            <SettingsIcon className="h-4 w-4 text-slate-400" aria-hidden="true" />
            Settings
          </button>
          <button type="button" role="menuitem" onClick={() => navigate("/")} className={itemClass}>
            <Globe className="h-4 w-4 text-slate-400" aria-hidden="true" />
            Visit public site
          </button>

          <div className="border-t border-slate-100 px-4 py-3">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              <Type className="h-3.5 w-3.5" aria-hidden /> Text size
            </p>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Text size">
              {TEXT_SIZE_OPTIONS.map((option, index) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={textSize === option.value}
                  title={option.label}
                  onClick={() => setTextSize(option.value)}
                  className={`rounded-lg py-1.5 font-semibold transition-colors ${
                    textSize === option.value ? "bg-white text-brand-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                  style={{ fontSize: `${0.8 + index * 0.15}rem` }}
                >
                  A
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLogoutClick();
            }}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-700 transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4 text-slate-400" aria-hidden="true" />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
