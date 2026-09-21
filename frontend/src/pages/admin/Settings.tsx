import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { PasswordInput } from "../../components/PasswordInput";
import { ProfilePictureUploader } from "../../components/ProfilePictureUploader";
import { SiteLogoUploader } from "../../components/SiteLogoUploader";
import { useAuth } from "../../context/AuthContext";
import { getMyAdminProfile, type AdminProfile } from "../../services/adminSettingsService";
import { changePassword } from "../../services/authService";
import { getAuthErrorMessage } from "../../utils/errorMessage";

export function Settings() {
  const { updateAvatar, logout } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [loadError, setLoadError] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<{
    current?: string;
    new?: string;
    confirm?: string;
  }>({});
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  useEffect(() => {
    getMyAdminProfile()
      .then(setProfile)
      .catch(() => setLoadError(true));
  }, []);

  function handleAvatarUploaded(updated: AdminProfile) {
    setProfile(updated);
    updateAvatar(updated.avatar_url);
  }

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordFieldErrors({});

    if (newPassword !== confirmPassword) {
      setPasswordFieldErrors({ confirm: "New password and confirmation do not match." });
      return;
    }

    setIsChangingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await logout();
      navigate("/login");
    } catch (err) {
      const message = getAuthErrorMessage(err, "Could not change your password.");
      const status = isAxiosError(err) ? err.response?.status : undefined;
      setPasswordFieldErrors(status === 401 ? { current: message } : { new: message });
    } finally {
      setIsChangingPassword(false);
    }
  }

  if (loadError) {
    return (
      <Card>
        <p className="text-sm text-red-600">Unable to load your account settings.</p>
      </Card>
    );
  }

  if (!profile) {
    return <LoadingSpinner label="Loading settings..." />;
  }

  return (
    <FadeIn>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Settings</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your profile, site logo, and password.
          </p>
        </div>

        <Card className="border-brand-100">
          <h2 className="font-display text-base font-semibold text-ink">Profile</h2>
          <div className="mt-4">
            <ProfilePictureUploader
              name={profile.name}
              avatarUrl={profile.avatar_url}
              onUploaded={handleAvatarUploaded}
            />
          </div>
          <dl className="mt-5 grid gap-3 border-t border-slate-100 pt-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Name</dt>
              <dd className="mt-0.5 font-medium text-ink">{profile.name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Username</dt>
              <dd className="mt-0.5 font-medium text-ink">{profile.username}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="mt-0.5 font-medium text-ink">{profile.email}</dd>
            </div>
          </dl>
        </Card>

        <Card className="border-brand-100">
          <h2 className="font-display text-base font-semibold text-ink">Site logo</h2>
          <p className="mt-1 text-sm text-slate-500">
            Replace the default E-Bayad mark used across the public site and admin panel.
          </p>
          <div className="mt-4">
            <SiteLogoUploader />
          </div>
        </Card>

        <Card className="border-brand-100">
          <h2 className="font-display text-base font-semibold text-ink">Password</h2>
          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <div>
              <PasswordInput
                label="Current Password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
              {passwordFieldErrors.current && (
                <p className="mt-1 text-sm text-red-600">{passwordFieldErrors.current}</p>
              )}
            </div>
            <div>
              <PasswordInput
                label="New Password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              {passwordFieldErrors.new && (
                <p className="mt-1 text-sm text-red-600">{passwordFieldErrors.new}</p>
              )}
            </div>
            <div>
              <PasswordInput
                label="Confirm New Password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              {passwordFieldErrors.confirm && (
                <p className="mt-1 text-sm text-red-600">{passwordFieldErrors.confirm}</p>
              )}
            </div>
            <Button type="submit" disabled={isChangingPassword}>
              {isChangingPassword ? "Saving..." : "Change Password"}
            </Button>
          </form>
        </Card>
      </div>
    </FadeIn>
  );
}
