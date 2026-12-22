import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  DoorOpen,
  FileText,
  Pencil,
  Receipt,
  Undo2,
  Wallet,
  XCircle,
  type LucideIcon,
} from "lucide-react";

export interface NotificationMeta {
  icon: LucideIcon;
  /** Background + icon colour of the small badge on the avatar. */
  tone: string;
}

const META: Record<string, NotificationMeta> = {
  // Money in
  payment_recorded: { icon: Wallet, tone: "bg-emerald-500 text-white" },
  payment_verified: { icon: Wallet, tone: "bg-emerald-500 text-white" },
  rent_payment_verified: { icon: Wallet, tone: "bg-emerald-500 text-white" },
  payment_updated: { icon: Pencil, tone: "bg-sky-500 text-white" },
  payment_reversed: { icon: Undo2, tone: "bg-rose-500 text-white" },
  // Bills and dates
  bill_issued: { icon: Receipt, tone: "bg-sky-500 text-white" },
  bill_due_soon: { icon: CalendarClock, tone: "bg-amber-500 text-white" },
  payment_schedule: { icon: CalendarClock, tone: "bg-amber-500 text-white" },
  bill_overdue: { icon: AlertTriangle, tone: "bg-rose-500 text-white" },
  bill_overdue_summary: { icon: AlertTriangle, tone: "bg-rose-500 text-white" },
  // Things waiting for the admin
  reservation_pending: { icon: FileText, tone: "bg-violet-500 text-white" },
  payment_proof_submitted: { icon: FileText, tone: "bg-violet-500 text-white" },
  rent_payment_submitted: { icon: FileText, tone: "bg-violet-500 text-white" },
  // Decisions
  reservation_approved: { icon: CheckCircle2, tone: "bg-brand-600 text-white" },
  account_reactivated: { icon: CheckCircle2, tone: "bg-brand-600 text-white" },
  reservation_rejected: { icon: XCircle, tone: "bg-rose-500 text-white" },
  payment_proof_rejected: { icon: XCircle, tone: "bg-rose-500 text-white" },
  rent_payment_rejected: { icon: XCircle, tone: "bg-rose-500 text-white" },
  // Room changes
  room_transfer: { icon: ArrowLeftRight, tone: "bg-sky-500 text-white" },
  checkout: { icon: DoorOpen, tone: "bg-slate-500 text-white" },
};

const FALLBACK: NotificationMeta = { icon: Bell, tone: "bg-slate-500 text-white" };

export function notificationMeta(type: string): NotificationMeta {
  return META[type] ?? FALLBACK;
}

export type NotificationRole = "admin" | "client" | "visitor";

/** Where the full notifications list lives for each kind of account. */
export function notificationsPagePath(role: string | undefined): string {
  if (role === "admin") return "/admin/notifications";
  if (role === "client") return "/client/notifications";
  return "/notifications";
}

/**
 * Where a notification goes when clicked. New notifications carry their
 * own link; this covers older ones saved before links existed.
 */
export function notificationHref(type: string, link: string | null, role: string | undefined): string {
  if (link) return link;
  if (role === "admin") {
    if (type === "rent_payment_submitted") return "/admin/payments?tab=verify";
    if (type === "reservation_pending" || type === "payment_proof_submitted") return "/admin/reservations?status=pending";
    if (type.startsWith("bill_") || type.startsWith("payment_")) return "/admin/payments";
    return "/admin/notifications";
  }
  if (role === "client") {
    if (type.startsWith("bill_")) return "/client/payments";
    if (type.startsWith("payment_") || type.startsWith("rent_payment_")) return "/client/payments?tab=history";
    if (type === "room_transfer") return "/client/room";
    return "/client";
  }
  return "/my-reservations";
}

/** Facebook-style short age: "Just now", "5m", "3h", "2d", "1w", then a date. */
export function shortTimeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  const date = new Date(then);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("en-PH", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

/** Full date and time for a tooltip. */
export function fullTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("en-PH", { dateStyle: "full", timeStyle: "short" })
    : "";
}
