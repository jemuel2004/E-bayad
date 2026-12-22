import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useNotificationCenter } from "../../context/NotificationContext";
import { useNotificationFeed, type FeedFilter } from "../../hooks/useNotificationFeed";
import { notificationsPagePath } from "../../utils/notificationMeta";
import { MoreMenu } from "../ui/RowActions";
import { NotificationList } from "./NotificationList";

/**
 * Facebook-style bell: red unread badge, and a dropdown with All / Unread,
 * "New" and "Earlier" sections, per-item ⋯ options and "See all".
 */
export function NotificationBell() {
  const { user } = useAuth();
  const { unreadCount } = useNotificationCenter();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const feed = useNotificationFeed(filter, open);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const pagePath = notificationsPagePath(user?.role);

  // Close on navigation, outside click and Escape. Clicks inside an item's
  // ⋯ menu (rendered in a portal) count as inside.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Element | null;
      if (!target || containerRef.current?.contains(target) || target.closest?.("[data-floating-menu]")) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("[data-floating-menu]")) {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const badge = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setFilter("all");
          setOpen((v) => !v);
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
          open ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
        }`}
      >
        <Bell className="h-5 w-5" strokeWidth={2} fill={open ? "currentColor" : "none"} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-2 top-[4.5rem] z-[70] flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-[400px] sm:max-h-[min(42rem,calc(100dvh-6rem))]"
        >
          <div className="flex items-center justify-between px-4 pb-1 pt-3">
            <h2 className="text-2xl font-bold text-slate-900">Notifications</h2>
            <MoreMenu
              appearance="icon"
              ariaLabel="Notification settings"
              entries={[
                {
                  label: "Mark all as read",
                  icon: CheckCheck,
                  disabled: unreadCount === 0,
                  onClick: () => void feed.markAllRead(),
                },
                {
                  label: "Open notifications page",
                  icon: ExternalLink,
                  onClick: () => {
                    setOpen(false);
                    navigate(pagePath);
                  },
                },
              ]}
            />
          </div>

          <div className="flex gap-2 px-4 pb-2 pt-1" role="tablist" aria-label="Show">
            {(["all", "unread"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-full px-3.5 py-1.5 text-[0.95rem] font-semibold transition-colors ${
                  filter === value ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {value === "all" ? "All" : "Unread"}
              </button>
            ))}
          </div>

          {feed.actionError && (
            <p className="mx-4 mb-1 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
              {feed.actionError}
            </p>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-thin">
            <NotificationList
              items={feed.items}
              status={feed.status}
              hasMore={feed.hasMore}
              loadingMore={feed.loadingMore}
              unreadOnly={filter === "unread"}
              onOpen={(n) => feed.open(n, () => setOpen(false))}
              onToggleRead={(n) => void feed.toggleRead(n)}
              onRemove={(n) => void feed.remove(n)}
              onLoadMore={() => void feed.loadMore()}
              onRetry={feed.retry}
            />
          </div>

          <div className="border-t border-slate-100 p-2">
            <Link
              to={pagePath}
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-center text-[0.95rem] font-semibold text-brand-700 transition-colors hover:bg-brand-50"
            >
              See all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
