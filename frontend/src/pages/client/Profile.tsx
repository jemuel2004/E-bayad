import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DoorOpen, KeyRound, Save } from "lucide-react";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import {
  getMyProfile,
  updateMyProfile,
  type ClientSelfProfile,
} from "../../services/clientDashboardService";
import { getApiErrorMessage } from "../../utils/errorMessage";

function formatCurrency(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function Profile() {
  const { user, updateUser } = useAuth();
  const [profile, setProfile] = useState<ClientSelfProfile | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getMyProfile()
      .then((data) => {
        setProfile(data);
        setName(data.name);
        setPhone(data.phone_number ?? "");
      })
      .catch(() => setError(true));
  }, []);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const updated = await updateMyProfile({
        name: name.trim(),
        phone_number: phone.trim(),
      });
      setProfile(updated);
      setName(updated.name);
      setPhone(updated.phone_number ?? "");
      setSaved(true);
      updateUser({ name: updated.name });
    } catch (err) {
      setSaveError(getApiErrorMessage(err, "Could not save your profile."));
    } finally {
      setSaving(false);
    }
  }

  if (error) {
    return <EmptyState title="Unable to load profile" description="Please try again shortly." />;
  }

  if (!profile) {
    return <LoadingSpinner label="Loading your profile..." />;
  }

  const dirty = name.trim() !== profile.name || phone.trim() !== (profile.phone_number ?? "");

  return (
    <div className="mx-auto max-w-2xl">
      <FadeIn>
        <h1 className="font-display text-2xl font-bold text-ink">Profile</h1>
        <p className="mt-1 text-sm text-slate-500">Your account and rental information.</p>
      </FadeIn>

      <FadeIn delay={60} className="mt-6">
        <Card className="border-brand-100">
          <div className="flex items-center gap-4">
            <Avatar
              name={profile.name}
              avatarUrl={profile.avatar_url ?? user?.avatar_url}
              size="lg"
            />
            <div>
              <p className="font-display text-lg font-semibold text-ink">{profile.name}</p>
              <p className="text-sm text-slate-500">{profile.email}</p>
              <div className="mt-1">
                <StatusBadge status={profile.status} />
              </div>
            </div>
          </div>

          <form onSubmit={handleSave} className="mt-6 space-y-4 border-t border-slate-100 pt-6">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Display name</span>
              <input
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Email</span>
              <input
                disabled
                value={profile.email}
                className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Phone number</span>
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setSaved(false);
                }}
                placeholder="09XXXXXXXXX"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
              />
            </label>

            {saveError && <p className="text-sm text-red-600">{saveError}</p>}
            {saved && !dirty && (
              <p className="text-sm text-brand-700">Profile saved successfully.</p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving || !dirty}>
                <Save size={16} />
                {saving ? "Saving..." : "Save changes"}
              </Button>
              <Link to="/client/change-password">
                <Button type="button" variant="secondary">
                  <KeyRound size={16} /> Change password
                </Button>
              </Link>
            </div>
          </form>
        </Card>
      </FadeIn>

      <FadeIn delay={120} className="mt-4">
        <Card className="border-brand-100">
          <h2 className="font-display text-lg font-semibold text-ink">Rental details</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Assigned room
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {profile.assigned_room
                  ? `Room ${profile.assigned_room.room_number} — ${profile.assigned_room.type}`
                  : "Not assigned"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Monthly rent
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {profile.monthly_rent != null ? formatCurrency(profile.monthly_rent) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Rental start
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {profile.rental_start_date
                  ? new Date(profile.rental_start_date).toLocaleDateString()
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Move-out date
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink">
                {profile.move_out_date
                  ? new Date(profile.move_out_date).toLocaleDateString()
                  : "—"}
              </dd>
            </div>
          </dl>
          {profile.assigned_room && (
            <Link
              to="/client/room"
              className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
            >
              <DoorOpen size={16} /> Open My Room
            </Link>
          )}
        </Card>
      </FadeIn>
    </div>
  );
}
