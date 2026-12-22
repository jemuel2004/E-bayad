import {
  BarChart3,
  Bell,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  LayoutDashboard,
  MessageCircle,
  Settings,
  Users,
} from "lucide-react";
import type { SidebarSection } from "../components/Sidebar";

export const adminNavSections: SidebarSection[] = [
  {
    links: [{ to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true }],
  },
  {
    label: "Manage",
    links: [
      { to: "/admin/rooms", label: "Rooms", icon: DoorOpen },
      { to: "/admin/clients", label: "Clients", icon: Users },
      { to: "/admin/reservations", label: "Reservations", icon: CalendarCheck },
      { to: "/admin/payments", label: "Payments", icon: CreditCard, badgeKey: "payments" },
    ],
  },
  {
    label: "Communicate",
    links: [
      { to: "/admin/messages", label: "Messages", icon: MessageCircle, badgeKey: "messages" },
      { to: "/admin/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Insights",
    links: [{ to: "/admin/reports", label: "Reports", icon: BarChart3 }],
  },
  {
    label: "System",
    links: [{ to: "/admin/settings", label: "Settings", icon: Settings }],
  },
];
