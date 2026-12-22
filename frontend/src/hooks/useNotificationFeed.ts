import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useNotificationCenter } from "../context/NotificationContext";
import { listNotifications, type AppNotification } from "../services/notificationService";
import { notificationHref } from "../utils/notificationMeta";

const PAGE_SIZE = 15;
const MAX_RELOAD = 50; // the API's page limit

export type FeedFilter = "all" | "unread";

/**
 * One list of notifications (bell panel or the full page): loads a page,
 * "see previous" paging, optimistic read/unread/remove, new ones slide in
 * at the top, and a quiet re-fetch when another tab changes something.
 */
export function useNotificationFeed(filter: FeedFilter, active: boolean) {
  const center = useNotificationCenter();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const loadedCount = useRef(0);
  const request = useRef(0);

  const load = useCallback(
    async (size: number, quiet: boolean) => {
      const ticket = ++request.current;
      if (!quiet) setStatus("loading");
      try {
        const page = await listNotifications({ filter, limit: Math.min(Math.max(size, PAGE_SIZE), MAX_RELOAD) });
        if (ticket !== request.current) return;
        setItems(page.items);
        setHasMore(page.has_more);
        loadedCount.current = page.items.length;
        setStatus("ready");
      } catch {
        if (ticket !== request.current) return;
        if (!quiet) setStatus("error");
      }
    },
    [filter],
  );

  // (Re)load when opened or the tab changes.
  useEffect(() => {
    if (!active) return;
    setActionError(null);
    void load(PAGE_SIZE, false);
  }, [active, load]);

  // Something changed elsewhere (another tab, mark-all-read): refresh what's shown.
  const { version, subscribeNew } = center;
  const firstVersion = useRef(version);
  useEffect(() => {
    if (!active || version === firstVersion.current) return;
    void load(loadedCount.current, true);
  }, [version, active, load]);

  // New notification over the realtime connection: put it on top.
  useEffect(() => {
    if (!active) return;
    return subscribeNew((notification) => {
      setItems((current) => (current.some((n) => n.id === notification.id) ? current : [notification, ...current]));
      loadedCount.current += 1;
    });
  }, [active, subscribeNew]);

  const loadMore = useCallback(async () => {
    const oldest = items[items.length - 1];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listNotifications({ filter, beforeId: oldest.id, limit: PAGE_SIZE });
      setItems((current) => {
        const seen = new Set(current.map((n) => n.id));
        return [...current, ...page.items.filter((n) => !seen.has(n.id))];
      });
      loadedCount.current += page.items.length;
      setHasMore(page.has_more);
    } catch {
      setActionError("Couldn't load older notifications. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  }, [filter, items, loadingMore]);

  function patch(id: number, changes: Partial<AppNotification> | null) {
    setItems((current) =>
      changes === null ? current.filter((n) => n.id !== id) : current.map((n) => (n.id === id ? { ...n, ...changes } : n)),
    );
  }

  const toggleRead = useCallback(
    async (notification: AppNotification) => {
      const read = !notification.is_read;
      setActionError(null);
      // In the Unread tab, a notification marked read leaves the list.
      patch(notification.id, filter === "unread" && read ? null : { is_read: read });
      try {
        await center.setRead(notification, read);
      } catch {
        setActionError("Couldn't update that notification.");
        void load(loadedCount.current, true);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [center.setRead, filter, load],
  );

  const remove = useCallback(
    async (notification: AppNotification) => {
      setActionError(null);
      patch(notification.id, null);
      try {
        await center.remove(notification);
      } catch {
        setActionError("Couldn't remove that notification.");
        void load(loadedCount.current, true);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [center.remove, load],
  );

  const markAllRead = useCallback(async () => {
    setActionError(null);
    setItems((current) => (filter === "unread" ? [] : current.map((n) => ({ ...n, is_read: true }))));
    try {
      await center.markAllRead();
    } catch {
      setActionError("Couldn't mark everything as read.");
      void load(loadedCount.current, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center.markAllRead, filter, load]);

  /** Opens what the notification is about and marks it read. */
  const open = useCallback(
    (notification: AppNotification, afterNavigate?: () => void) => {
      if (!notification.is_read) {
        patch(notification.id, filter === "unread" ? null : { is_read: true });
        center.setRead(notification, true).catch(() => undefined);
      }
      afterNavigate?.();
      navigate(notificationHref(notification.type, notification.link, user?.role));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [center.setRead, filter, navigate, user?.role],
  );

  const retry = useCallback(() => void load(PAGE_SIZE, false), [load]);

  return { items, status, hasMore, loadingMore, actionError, loadMore, toggleRead, remove, markAllRead, open, retry };
}
