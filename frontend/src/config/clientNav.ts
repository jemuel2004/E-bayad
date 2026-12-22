import {
  Bell,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  LayoutDashboard,
  MessageCircle,
  Settings,
} from "lucide-react";
import type { SidebarSection } from "../components/Sidebar";

export const clientNavSections: SidebarSection[] = [
  {
    links: [{ to: "/client", label: "Dashboard", icon: LayoutDashboard, end: true }],
  },
  {
    label: "My stay",
    links: [
      { to: "/client/room", label: "My Room", icon: DoorOpen },
      { to: "/client/payments", label: "Payments", icon: CreditCard },
      { to: "/client/reservation-status", label: "Reservations", icon: CalendarCheck },
    ],
  },
  {
    label: "Communicate",
    links: [
      { to: "/client/messages", label: "Messages", icon: MessageCircle, badgeKey: "messages" },
      { to: "/client/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Account",
    links: [{ to: "/client/settings", label: "Settings", icon: Settings }],
  },
];
