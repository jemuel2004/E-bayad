import { Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { AdminLayout } from "../layouts/AdminLayout";
import { ClientLayout } from "../layouts/ClientLayout";
import { PublicLayout } from "../layouts/PublicLayout";
import { ClientManagement } from "../pages/admin/ClientManagement";
import { Dashboard as AdminDashboard } from "../pages/admin/Dashboard";
import { Notifications as AdminNotifications } from "../pages/admin/Notifications";
import { PaymentManagement } from "../pages/admin/PaymentManagement";
import { Reports } from "../pages/admin/Reports";
import { ReservationManagement } from "../pages/admin/ReservationManagement";
import { RoomManagement } from "../pages/admin/RoomManagement";
import { Settings } from "../pages/admin/Settings";
import { Dashboard as ClientDashboard } from "../pages/client/Dashboard";
import { MyPayments } from "../pages/client/MyPayments";
import { MyRoom } from "../pages/client/MyRoom";
import { Notifications as ClientNotifications } from "../pages/client/Notifications";
import { PaymentHistory } from "../pages/client/PaymentHistory";
import { Profile } from "../pages/client/Profile";
import { ReservationStatus } from "../pages/client/ReservationStatus";
import { About } from "../pages/public/About";
import { AIAssistant } from "../pages/public/AIAssistant";
import { ChangePassword } from "../pages/public/ChangePassword";
import { Contact } from "../pages/public/Contact";
import { Home } from "../pages/public/Home";
import { Login } from "../pages/public/Login";
import { MyReservations } from "../pages/public/MyReservations";
import { RoomDetails } from "../pages/public/RoomDetails";
import { Rooms } from "../pages/public/Rooms";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/rooms" element={<Rooms />} />
        <Route path="/rooms/:roomId" element={<RoomDetails />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/ai-assistant" element={<AIAssistant />} />
        <Route path="/my-reservations" element={<MyReservations />} />
        <Route path="/login" element={<Login />} />
        <Route path="/change-password" element={<ChangePassword />} />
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
        <Route path="reports" element={<Reports />} />
        <Route path="notifications" element={<AdminNotifications />} />
        <Route path="settings" element={<Settings />} />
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
        <Route path="payments" element={<MyPayments />} />
        <Route path="payment-history" element={<PaymentHistory />} />
        <Route path="notifications" element={<ClientNotifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="change-password" element={<ChangePassword />} />
      </Route>
    </Routes>
  );
}
