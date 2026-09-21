import {
  Bell,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  KeyRound,
  LayoutDashboard,
  Receipt,
  UserCircle,
} from "lucide-react";
import type { SidebarLink } from "../components/Sidebar";

export const clientNavLinks: SidebarLink[] = [
  { to: "/client", label: "Dashboard", icon: LayoutDashboard },
  { to: "/client/room", label: "My Room", icon: DoorOpen },
  { to: "/client/reservation-status", label: "Reservation Status", icon: CalendarCheck },
  { to: "/client/payments", label: "My Payments", icon: CreditCard },
  { to: "/client/payment-history", label: "Payment History", icon: Receipt },
  { to: "/client/notifications", label: "Notifications", icon: Bell },
  { to: "/client/profile", label: "Profile", icon: UserCircle },
  { to: "/client/change-password", label: "Change Password", icon: KeyRound },
];
