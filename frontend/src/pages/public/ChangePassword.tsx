import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { PasswordInput } from "../../components/PasswordInput";
import { useAuth } from "../../context/AuthContext";
import { changePassword } from "../../services/authService";
import { getAuthErrorMessage } from "../../utils/errorMessage";

export function ChangePassword() {
  const { user, isLoading, markPasswordChanged } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isLoading) {
    return <LoadingSpinner label="Checking your session..." />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);

    if (newPassword !== confirmPassword) {
      setMessage("New password and confirmation do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      markPasswordChanged();
      navigate(user?.role === "admin" ? "/admin" : "/client");
    } catch (error) {
      setMessage(getAuthErrorMessage(error, "Could not change your password."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex justify-center py-12">
      <Card className="w-full max-w-sm">
        <h1 className="mb-2 text-xl font-bold text-slate-900">Change Password</h1>
        <p className="mb-6 text-sm text-slate-600">
          {user.must_change_password
            ? "For security, you must set a new password before continuing."
            : "Update the password you use to sign in."}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <PasswordInput
            label="Current Password"
            required
            autoFocus
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <PasswordInput
            label="New Password"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <PasswordInput
            label="Confirm New Password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          <Button type="submit" disabled={isSubmitting} className="w-full justify-center">
            {isSubmitting ? "Saving..." : "Change Password"}
          </Button>
        </form>

        {message && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{message}</p>
        )}
      </Card>
    </div>
  );
}
