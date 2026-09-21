import {
  BarChart3,
  Bell,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";
import type { SidebarLink } from "../components/Sidebar";

export const adminNavLinks: SidebarLink[] = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/rooms", label: "Room Management", icon: DoorOpen },
  { to: "/admin/clients", label: "Client Management", icon: Users },
  { to: "/admin/reservations", label: "Reservation Management", icon: CalendarCheck },
  { to: "/admin/payments", label: "Payment Management", icon: CreditCard },
  { to: "/admin/reports", label: "Reports", icon: BarChart3 },
  { to: "/admin/notifications", label: "Notifications", icon: Bell },
  { to: "/admin/settings", label: "Settings", icon: Settings },
];
