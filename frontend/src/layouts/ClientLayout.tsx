import { LogOut } from "lucide-react";
import { useMemo, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { ClientNotificationBell } from "../components/ClientNotificationBell";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PageFade } from "../components/PageFade";
import { Sidebar } from "../components/Sidebar";
import { Topbar } from "../components/Topbar";
import { clientNavLinks } from "../config/clientNav";
import { useAuth } from "../context/AuthContext";

const headingByPath: Record<string, string> = {
  "/client": "Dashboard",
  "/client/room": "My Room",
  "/client/reservation-status": "Reservation Status",
  "/client/payments": "My Payments",
  "/client/payment-history": "Payment History",
  "/client/notifications": "Notifications",
  "/client/profile": "Profile",
  "/client/change-password": "Change Password",
};

export function ClientLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const heading = useMemo(() => headingByPath[pathname] ?? "Client Portal", [pathname]);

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
        title="Client Portal"
        links={clientNavLinks}
        logoTo="/"
        footer={(collapsed) => (
          <div className="space-y-2">
            <div className={`flex items-center gap-3 ${collapsed ? "justify-center" : "px-1"}`}>
              <Avatar name={user?.name ?? "Client"} avatarUrl={user?.avatar_url} />
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{user?.name}</p>
                  <p className="text-xs text-slate-500">Client</p>
                </div>
              )}
            </div>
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
          </div>
        )}
      />
      <div className="flex flex-1 flex-col">
        <Topbar
          heading={heading}
          right={
            <div className="flex items-center gap-1">
              <ClientNotificationBell />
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
