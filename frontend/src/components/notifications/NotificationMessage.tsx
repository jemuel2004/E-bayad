import type { AppNotification } from "../../services/notificationService";

/**
 * The notification text with the person's name in bold wherever it
 * appears ("New reservation from **Jose Rizal** for Room 102"), like Facebook.
 */
export function NotificationMessage({ notification }: { notification: AppNotification }) {
  const name = notification.actor?.name;
  const at = name ? notification.message.indexOf(name) : -1;
  if (!name || at < 0) return <>{notification.message}</>;
  return (
    <>
      {notification.message.slice(0, at)}
      <strong className="font-semibold text-slate-900">{name}</strong>
      {notification.message.slice(at + name.length)}
    </>
  );
}
