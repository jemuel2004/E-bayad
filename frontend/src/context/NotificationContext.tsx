import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
  removeNotification,
  type AppNotification,
} from "../services/notificationService";
import { useChatOptional } from "./ChatContext";

type NewListener = (notification: AppNotification) => void;

interface NotificationCenterValue {
  unreadCount: number;
  /** Goes up whenever notifications change (this tab or another); open lists re-fetch. */
  version: number;
  /** True when new notifications arrive instantly over the realtime connection. */
  live: boolean;
  refresh: () => void;
  subscribeNew: (listener: NewListener) => () => void;
  setRead: (notification: AppNotification, read: boolean) => Promise<void>;
  markAllRead: () => Promise<void>;
  remove: (notification: AppNotification) => Promise<void>;
}

const NotificationContext = createContext<NotificationCenterValue | undefined>(undefined);

/**
 * The bell's unread count plus a stream of new notifications, shared by the
 * bell, the toasts and the Notifications page. Inside the portals it rides
 * the realtime connection; on the public site (no socket) it polls.
 */
export function NotificationProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const chat = useChatOptional();
  const [unreadCount, setUnreadCount] = useState(0);
  const [version, setVersion] = useState(0);
  const listeners = useRef(new Set<NewListener>());
  const countRequest = useRef(0);

  const refresh = useCallback(() => {
    const ticket = ++countRequest.current;
    if (!enabled) {
      setUnreadCount(0);
      return;
    }
    getUnreadNotificationCount()
      .then((count) => {
        // Ignore an older response that lands after a newer one.
        if (ticket === countRequest.current) setUnreadCount(count);
      })
      .catch(() => undefined);
  }, [enabled]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Realtime: new notifications, and reads/removals from other tabs.
  const subscribe = chat?.subscribe;
  useEffect(() => {
    if (!subscribe) return;
    return subscribe((event) => {
      if (event.type === "notification.new" && event.notification) {
        const notification = event.notification as AppNotification;
        setUnreadCount((count) => count + 1);
        listeners.current.forEach((listener) => {
          try {
            listener(notification);
          } catch (error) {
            console.error("Notification listener failed", error);
          }
        });
      } else if (event.type === "notifications.changed" || event.type === "reconnected") {
        refresh();
        setVersion((v) => v + 1);
      }
    });
  }, [subscribe, refresh]);

  // Fallback polling: always on the public site, rarely when the socket is up.
  const live = chat?.status === "online";
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(refresh, live ? 300_000 : 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, live, refresh]);

  const subscribeNew = useCallback((listener: NewListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const setRead = useCallback(
    async (notification: AppNotification, read: boolean) => {
      if (notification.is_read === read) return;
      setUnreadCount((count) => Math.max(0, count + (read ? -1 : 1)));
      try {
        await (read ? markNotificationRead(notification.id) : markNotificationUnread(notification.id));
      } catch (error) {
        refresh();
        throw error;
      }
    },
    [refresh],
  );

  const markAllRead = useCallback(async () => {
    const before = unreadCount;
    setUnreadCount(0);
    try {
      await markAllNotificationsRead();
    } catch (error) {
      setUnreadCount(before);
      throw error;
    }
  }, [unreadCount]);

  const remove = useCallback(
    async (notification: AppNotification) => {
      if (!notification.is_read) setUnreadCount((count) => Math.max(0, count - 1));
      try {
        await removeNotification(notification.id);
      } catch (error) {
        refresh();
        throw error;
      }
    },
    [refresh],
  );

  const value = useMemo(
    () => ({ unreadCount, version, live, refresh, subscribeNew, setRead, markAllRead, remove }),
    [unreadCount, version, live, refresh, subscribeNew, setRead, markAllRead, remove],
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotificationCenter(): NotificationCenterValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotificationCenter must be used within NotificationProvider");
  return ctx;
}
