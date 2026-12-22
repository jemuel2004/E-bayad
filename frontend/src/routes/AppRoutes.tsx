import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { LoadingSpinner } from "../components/LoadingSpinner";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { SettingsIndex } from "../components/settings/SettingsShell";
import { AdminLayout } from "../layouts/AdminLayout";
import { ClientLayout } from "../layouts/ClientLayout";
import { PublicLayout } from "../layouts/PublicLayout";
import { ClientManagement } from "../pages/admin/ClientManagement";
import { Dashboard as AdminDashboard } from "../pages/admin/Dashboard";
import { PaymentManagement } from "../pages/admin/PaymentManagement";
import { Reports } from "../pages/admin/Reports";
import { ReservationManagement } from "../pages/admin/ReservationManagement";
import { RoomManagement } from "../pages/admin/RoomManagement";
import { Dashboard as ClientDashboard } from "../pages/client/Dashboard";
import { MyRoom } from "../pages/client/MyRoom";
import { Payments } from "../pages/client/Payments";
import { ReservationStatus } from "../pages/client/ReservationStatus";
import { About } from "../pages/public/About";
import { AIAssistant } from "../pages/public/AIAssistant";
import { ChangePassword } from "../pages/public/ChangePassword";
import { Home } from "../pages/public/Home";
import { Login } from "../pages/public/Login";
import { MyReservations } from "../pages/public/MyReservations";
import { RoomDetails } from "../pages/public/RoomDetails";
import { NotificationsPage } from "../pages/shared/NotificationsPage";
import { NotFound } from "../pages/public/NotFound";
import { Rooms } from "../pages/public/Rooms";
import {
  AdminProfileSection,
  ClientProfileSection,
  DisplaySection,
  PasswordSection,
} from "../pages/settings/AccountSections";
import { EmailSection } from "../pages/settings/EmailSection";
import { AdminSettings, ClientSettings } from "../pages/settings/SettingsPages";
import {
  BrandingSection,
  ContactSection,
  MessagingSection,
  PaymentsSection,
} from "../pages/settings/SystemSections";

// Pages with the map (Leaflet) or the messenger load on demand, so the
// first page load stays small on phones.
const Contact = lazy(() => import("../pages/public/Contact").then((m) => ({ default: m.Contact })));
const Location = lazy(() => import("../pages/public/Location").then((m) => ({ default: m.Location })));
const LocationSection = lazy(() =>
  import("../pages/settings/LocationSection").then((m) => ({ default: m.LocationSection })),
);
const Messages = lazy(() => import("../pages/shared/Messages").then((m) => ({ default: m.Messages })));

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingSpinner label="Loading…" />}>{children}</Suspense>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/rooms" element={<Rooms />} />
        <Route path="/rooms/:roomId" element={<RoomDetails />} />
        <Route path="/location" element={<Lazy><Location /></Lazy>} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Lazy><Contact /></Lazy>} />
        <Route path="/ai-assistant" element={<AIAssistant />} />
        <Route path="/my-reservations" element={<MyReservations />} />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      <Route
        path="/admin"
        element={
          <ProtectedRoute role="admin">
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="rooms" element={<RoomManagement />} />
        <Route path="clients" element={<ClientManagement />} />
        <Route path="reservations" element={<ReservationManagement />} />
        <Route path="payments" element={<PaymentManagement />} />
        <Route path="messages" element={<Lazy><Messages /></Lazy>} />
        <Route path="messages/:conversationId" element={<Lazy><Messages /></Lazy>} />
        <Route path="reports" element={<Reports />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="settings" element={<AdminSettings />}>
          <Route index element={<SettingsIndex first="profile" />} />
          <Route path="profile" element={<AdminProfileSection />} />
          <Route path="password" element={<PasswordSection />} />
          <Route path="display" element={<DisplaySection />} />
          <Route path="branding" element={<BrandingSection />} />
          <Route path="contact" element={<ContactSection />} />
          <Route path="location" element={<Lazy><LocationSection /></Lazy>} />
          <Route path="payments" element={<PaymentsSection />} />
          <Route path="messaging" element={<MessagingSection />} />
          <Route path="email" element={<EmailSection />} />
          <Route path="*" element={<Navigate to="/admin/settings" replace />} />
        </Route>
        <Route path="*" element={<NotFound home="/admin" />} />
      </Route>

      <Route
        path="/client"
        element={
          <ProtectedRoute role="client">
            <ClientLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<ClientDashboard />} />
        <Route path="room" element={<MyRoom />} />
        <Route path="reservation-status" element={<ReservationStatus />} />
        <Route path="payments" element={<Payments />} />
        <Route path="messages" element={<Lazy><Messages /></Lazy>} />
        <Route path="messages/:conversationId" element={<Lazy><Messages /></Lazy>} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="settings" element={<ClientSettings />}>
          <Route index element={<SettingsIndex first="profile" />} />
          <Route path="profile" element={<ClientProfileSection />} />
          <Route path="password" element={<PasswordSection />} />
          <Route path="display" element={<DisplaySection />} />
          <Route path="*" element={<Navigate to="/client/settings" replace />} />
        </Route>
        {/* Old addresses, kept so bookmarks and notification links still work. */}
        <Route path="payment-history" element={<Navigate to="/client/payments?tab=history" replace />} />
        <Route path="profile" element={<Navigate to="/client/settings/profile" replace />} />
        <Route path="change-password" element={<Navigate to="/client/settings/password" replace />} />
        <Route path="*" element={<NotFound home="/client" />} />
      </Route>
    </Routes>
  );
}
