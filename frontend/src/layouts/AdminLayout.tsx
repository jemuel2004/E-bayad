import { LogOut } from "lucide-react";
import { useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { AdminNotificationBell } from "../components/AdminNotificationBell";
import { AdminProfileMenu } from "../components/AdminProfileMenu";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PageFade } from "../components/PageFade";
import { Sidebar } from "../components/Sidebar";
import { Topbar } from "../components/Topbar";
import { adminNavLinks } from "../config/adminNav";
import { useAuth } from "../context/AuthContext";

const headingByPath: Record<string, string> = {
  "/admin": "Dashboard",
  "/admin/rooms": "Room Management",
  "/admin/clients": "Client Management",
  "/admin/reservations": "Reservation Management",
  "/admin/payments": "Payment Management",
  "/admin/reports": "Reports",
  "/admin/notifications": "Notifications",
  "/admin/settings": "Settings",
};

export function AdminLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const heading = useMemo(() => {
    return headingByPath[pathname] ?? "Admin Dashboard";
  }, [pathname]);

  async function handleConfirmLogout() {
    setIsLoggingOut(true);
    await logout();
    setIsLoggingOut(false);
    setConfirmingLogout(false);
    navigate("/login");
  }

  return (
    <div className="flex min-h-screen bg-sand">
      <Sidebar
        title="Admin Panel"
        links={adminNavLinks}
        logoTo="/"
        footer={(collapsed) => (
          <button
            type="button"
            onClick={() => setConfirmingLogout(true)}
            title={collapsed ? "Log out" : undefined}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-all duration-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <LogOut className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
            {!collapsed && <span>Log out</span>}
          </button>
        )}
      />
      <div className="flex flex-1 flex-col">
        <Topbar
          heading={heading}
          right={
            <div className="flex items-center gap-1">
              <AdminNotificationBell />
              <AdminProfileMenu onLogoutClick={() => setConfirmingLogout(true)} />
            </div>
          }
        />
        <main className="flex-1 p-6">
          <PageFade>
            <Outlet />
          </PageFade>
        </main>
      </div>

      <ConfirmDialog
        open={confirmingLogout}
        title="Log out"
        message="Are you sure you want to log out?"
        confirmLabel="Log out"
        isConfirming={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmingLogout(false)}
      />
    </div>
  );
}
