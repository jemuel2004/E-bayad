import { BellOff } from "lucide-react";
import type { AppNotification } from "../../services/notificationService";
import { NotificationItem } from "./NotificationItem";

interface NotificationListProps {
  items: AppNotification[];
  status: "loading" | "ready" | "error";
  hasMore: boolean;
  loadingMore: boolean;
  unreadOnly: boolean;
  onOpen: (notification: AppNotification) => void;
  onToggleRead: (notification: AppNotification) => void;
  onRemove: (notification: AppNotification) => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

function Skeleton() {
  return (
    <ul className="space-y-1 px-2" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-3 px-2.5 py-2.5">
          <span className="h-14 w-14 flex-shrink-0 animate-pulse rounded-full bg-slate-100" />
          <span className="flex-1 space-y-2">
            <span className="block h-3.5 w-11/12 animate-pulse rounded bg-slate-100" />
            <span className="block h-3.5 w-2/3 animate-pulse rounded bg-slate-100" />
            <span className="block h-3 w-12 animate-pulse rounded bg-slate-100" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "New" (unread) and "Earlier" sections, like Facebook. */
export function NotificationList({
  items,
  status,
  hasMore,
  loadingMore,
  unreadOnly,
  onOpen,
  onToggleRead,
  onRemove,
  onLoadMore,
  onRetry,
}: NotificationListProps) {
  if (status === "loading" && items.length === 0) return <Skeleton />;

  if (status === "error" && items.length === 0) {
    return (
      <div className="px-4 py-10 text-center">
        <p className="text-[0.95rem] text-slate-600">Couldn't load notifications.</p>
        <button type="button" onClick={onRetry} className="mt-2 text-sm font-semibold text-brand-700 hover:underline">
          Try again
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <BellOff className="h-7 w-7" aria-hidden />
        </span>
        <p className="mt-3 font-semibold text-slate-700">{unreadOnly ? "You're all caught up" : "No notifications yet"}</p>
        <p className="mt-1 text-sm text-slate-500">
          {unreadOnly ? "There's nothing unread right now." : "Updates about payments, bills and reservations show up here."}
        </p>
      </div>
    );
  }

  const fresh = items.filter((n) => !n.is_read);
  const earlier = items.filter((n) => n.is_read);
  const sections = [
    { title: "New", list: fresh },
    { title: "Earlier", list: earlier },
  ].filter((s) => s.list.length > 0);

  return (
    <div className="pb-2">
      {sections.map((section) => (
        <section key={section.title} aria-label={section.title} className="px-2">
          <h3 className="px-2.5 pb-1 pt-3 text-[1.05rem] font-bold text-slate-900">{section.title}</h3>
          <ul>
            {section.list.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onOpen={onOpen}
                onToggleRead={onToggleRead}
                onRemove={onRemove}
              />
            ))}
          </ul>
        </section>
      ))}
      {hasMore && (
        <div className="px-4 pt-2">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="w-full rounded-xl bg-slate-100 px-4 py-2.5 text-[0.95rem] font-semibold text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-60"
          >
            {loadingMore ? "Loading…" : "See previous notifications"}
          </button>
        </div>
      )}
    </div>
  );
}
