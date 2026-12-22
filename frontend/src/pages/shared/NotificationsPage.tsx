import { Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { NotificationList } from "../../components/notifications/NotificationList";
import { PageHeader } from "../../components/PageHeader";
import { useNotificationCenter } from "../../context/NotificationContext";
import { useNotificationFeed, type FeedFilter } from "../../hooks/useNotificationFeed";

/** The full notifications list (admin, tenant and visitor). */
export function NotificationsPage() {
  const { unreadCount } = useNotificationCenter();
  const [filter, setFilter] = useState<FeedFilter>("all");
  const feed = useNotificationFeed(filter, true);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        icon={Bell}
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up."}
        actions={
          <button
            type="button"
            onClick={() => void feed.markAllRead()}
            disabled={unreadCount === 0}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-brand-300 hover:bg-brand-50/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" aria-hidden /> Mark all as read
          </button>
        }
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex gap-2 border-b border-slate-100 px-4 py-3" role="tablist" aria-label="Show">
          {(["all", "unread"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full px-4 py-1.5 text-[0.95rem] font-semibold transition-colors ${
                filter === value ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {value === "all" ? "All" : `Unread${unreadCount > 0 ? ` (${unreadCount})` : ""}`}
            </button>
          ))}
        </div>

        {feed.actionError && (
          <p className="mx-4 mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
            {feed.actionError}
          </p>
        )}

        <NotificationList
          items={feed.items}
          status={feed.status}
          hasMore={feed.hasMore}
          loadingMore={feed.loadingMore}
          unreadOnly={filter === "unread"}
          onOpen={(n) => feed.open(n)}
          onToggleRead={(n) => void feed.toggleRead(n)}
          onRemove={(n) => void feed.remove(n)}
          onLoadMore={() => void feed.loadMore()}
          onRetry={feed.retry}
        />
      </div>
    </div>
  );
}
