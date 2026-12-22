import { Building2, Check, Mail, Trash2 } from "lucide-react";
import type { AppNotification } from "../../services/notificationService";
import { fullTimestamp, notificationMeta, shortTimeAgo } from "../../utils/notificationMeta";
import { Avatar } from "../Avatar";
import { MoreMenu } from "../ui/RowActions";
import { NotificationMessage } from "./NotificationMessage";

interface NotificationItemProps {
  notification: AppNotification;
  onOpen: (notification: AppNotification) => void;
  onToggleRead: (notification: AppNotification) => void;
  onRemove: (notification: AppNotification) => void;
}

export function NotificationItem({ notification, onOpen, onToggleRead, onRemove }: NotificationItemProps) {
  const { icon: TypeIcon, tone } = notificationMeta(notification.type);
  const unread = !notification.is_read;

  return (
    <li className="group relative">
      <div
        role="link"
        tabIndex={0}
        onClick={() => onOpen(notification)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen(notification);
          }
        }}
        className="flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
      >
        <div className="relative flex-shrink-0">
          {notification.actor ? (
            <Avatar name={notification.actor.name} avatarUrl={notification.actor.avatar_url} size="lg" />
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-1 ring-brand-100">
              <Building2 className="h-6 w-6" aria-hidden />
            </span>
          )}
          <span
            className={`absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full ring-2 ring-white ${tone}`}
            aria-hidden
          >
            <TypeIcon className="h-3.5 w-3.5" strokeWidth={2.5} />
          </span>
        </div>

        <div className={`min-w-0 flex-1 ${unread ? "pr-[4.5rem]" : "pr-11"}`}>
          <p className={`text-[0.95rem] leading-snug ${unread ? "text-slate-800" : "text-slate-500"}`}>
            <NotificationMessage notification={notification} />
          </p>
          <p
            className={`mt-0.5 text-[0.8rem] ${unread ? "font-semibold text-brand-700" : "text-slate-400"}`}
            title={fullTimestamp(notification.created_at)}
          >
            {shortTimeAgo(notification.created_at)}
          </p>
        </div>

        {unread && (
          <span className="absolute right-3 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-brand-600" aria-label="Unread" />
        )}
      </div>

      {/* ⋯ options: on hover with a mouse, always visible on touch screens. */}
      <div
        className={`absolute top-1/2 -translate-y-1/2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${
          unread ? "right-8" : "right-2"
        }`}
      >
        <MoreMenu
          appearance="icon"
          ariaLabel="Notification options"
          entries={[
            unread
              ? { label: "Mark as read", icon: Check, onClick: () => onToggleRead(notification) }
              : { label: "Mark as unread", icon: Mail, onClick: () => onToggleRead(notification) },
            { label: "Remove this notification", icon: Trash2, onClick: () => onRemove(notification) },
          ]}
        />
      </div>
    </li>
  );
}
