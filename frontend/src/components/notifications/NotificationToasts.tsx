import { Building2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useNotificationCenter } from "../../context/NotificationContext";
import type { AppNotification } from "../../services/notificationService";
import { notificationHref, notificationMeta } from "../../utils/notificationMeta";
import { Avatar } from "../Avatar";
import { NotificationMessage } from "./NotificationMessage";

const VISIBLE_MS = 7000;
const MAX_TOASTS = 3;

function Toast({
  notification,
  onOpen,
  onDismiss,
}: {
  notification: AppNotification;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const { icon: TypeIcon, tone } = notificationMeta(notification.type);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => dismissRef.current(), VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [paused]);

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl toast-in sm:w-[22rem]"
    >
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 p-3 pr-10 text-left hover:bg-slate-50">
        <span className="relative flex-shrink-0">
          {notification.actor ? (
            <Avatar name={notification.actor.name} avatarUrl={notification.actor.avatar_url} size="md" />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Building2 className="h-5 w-5" aria-hidden />
            </span>
          )}
          <span className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white ${tone}`} aria-hidden>
            <TypeIcon className="h-3 w-3" strokeWidth={2.5} />
          </span>
        </span>
        <span className="min-w-0">
          <span className="block text-xs font-semibold uppercase tracking-wide text-brand-700">New notification</span>
          <span className="line-clamp-3 text-[0.9rem] leading-snug text-slate-700">
            <NotificationMessage notification={notification} />
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Pop-ups in the bottom-left corner when a notification arrives, like Facebook. */
export function NotificationToasts() {
  const { subscribeNew, setRead } = useNotificationCenter();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [toasts, setToasts] = useState<AppNotification[]>([]);
  const onNotificationsPage = pathname.endsWith("/notifications");
  const onPageRef = useRef(onNotificationsPage);
  onPageRef.current = onNotificationsPage;

  useEffect(
    () =>
      subscribeNew((notification) => {
        // The Notifications page already shows it arriving at the top.
        if (onPageRef.current) return;
        setToasts((current) => [notification, ...current.filter((t) => t.id !== notification.id)].slice(0, MAX_TOASTS));
      }),
    [subscribeNew],
  );

  if (toasts.length === 0) return null;

  const dismiss = (id: number) => setToasts((current) => current.filter((t) => t.id !== id));

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-[80] flex flex-col-reverse items-stretch gap-2 sm:inset-x-auto sm:bottom-5 sm:left-5 sm:items-start"
    >
      {toasts.map((notification) => (
        <Toast
          key={notification.id}
          notification={notification}
          onDismiss={() => dismiss(notification.id)}
          onOpen={() => {
            dismiss(notification.id);
            setRead(notification, true).catch(() => undefined);
            navigate(notificationHref(notification.type, notification.link, user?.role));
          }}
        />
      ))}
    </div>
  );
}
