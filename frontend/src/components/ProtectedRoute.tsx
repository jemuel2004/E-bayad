import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import type { UserRole } from "../services/authService";
import { LoadingSpinner } from "./LoadingSpinner";

export function ProtectedRoute({ role, children }: { role?: UserRole; children: ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingSpinner label="Checking your session..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (role && user.role !== role) {
    return <Navigate to="/login" replace />;
  }

  // UX flow, not a security boundary — the real authorization is enforced
  // server-side on every request via the JWT's role claim. This just keeps
  // a user with a temporary password out of the dashboard UI until they set
  // their own, and can be bypassed by calling the API directly without any
  // change in what that user is actually allowed to do.
  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  return <>{children}</>;
}
