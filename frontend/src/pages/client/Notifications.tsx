import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import {
  listClientNotifications,
  markAllClientNotificationsRead,
  markClientNotificationRead,
  type ClientNotification,
} from "../../services/clientNotificationService";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function Notifications() {
  const [items, setItems] = useState<ClientNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await listClientNotifications(unreadOnly);
      setItems(data.items);
      setUnreadCount(data.unread_count);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [unreadOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleMarkRead(id: number) {
    setBusy(true);
    try {
      await markClientNotificationRead(id);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAll() {
    setBusy(true);
    try {
      await markAllClientNotificationsRead();
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <FadeIn>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">Notifications</h1>
            <p className="mt-1 text-sm text-slate-500">
              Updates about your reservation and payments.
              {unreadCount > 0 ? ` ${unreadCount} unread.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => setUnreadOnly((v) => !v)}
              disabled={busy}
            >
              {unreadOnly ? "Show all" : "Unread only"}
            </Button>
            <Button onClick={() => void handleMarkAll()} disabled={busy || unreadCount === 0}>
              <CheckCheck size={16} />
              Mark all read
            </Button>
          </div>
        </div>
      </FadeIn>

      {loading && (
        <div className="mt-10">
          <LoadingSpinner label="Loading notifications..." />
        </div>
      )}

      {error && !loading && (
        <FadeIn className="mt-6">
          <Card>
            <p className="text-sm text-red-600">Unable to load notifications.</p>
            <Button className="mt-3" onClick={() => void load()}>
              Retry
            </Button>
          </Card>
        </FadeIn>
      )}

      {!loading && !error && items.length === 0 && (
        <FadeIn className="mt-6">
          <EmptyState
            title={unreadOnly ? "No unread notifications" : "No notifications yet"}
            description={
              unreadOnly
                ? "You're caught up — switch to Show all to see older alerts."
                : "Reservation approvals, rejections, and payment updates will show up here."
            }
          />
        </FadeIn>
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="mt-6 space-y-3">
          {items.map((item, index) => (
            <FadeIn key={item.id} delay={index * 40}>
              <li>
                <Card
                  className={`flex gap-3 transition-colors ${
                    item.is_read ? "border-slate-200" : "border-brand-200 bg-brand-50/40"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full ${
                      item.is_read ? "bg-slate-100 text-slate-500" : "bg-white text-brand-700 shadow-sm"
                    }`}
                  >
                    <Bell size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${item.is_read ? "text-slate-700" : "font-medium text-ink"}`}>
                      {item.message}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{formatWhen(item.created_at)}</p>
                  </div>
                  {!item.is_read && (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleMarkRead(item.id)}
                    >
                      Mark read
                    </Button>
                  )}
                </Card>
              </li>
            </FadeIn>
          ))}
        </ul>
      )}
    </div>
  );
}
