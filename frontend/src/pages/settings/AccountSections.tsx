import { isAxiosError } from "axios";
import { Camera, CheckCircle2, DoorOpen, KeyRound, Type, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ImageCropModal } from "../../components/ImageCropModal";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { PasswordInput } from "../../components/PasswordInput";
import { Field, Panel, SaveBar, SectionIntro } from "../../components/settings/SettingsUI";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/apiClient";
import {
  getMyAdminProfile,
  uploadProfilePicture,
  type AdminProfile,
} from "../../services/adminSettingsService";
import { changePassword } from "../../services/authService";
import {
  getMyProfile,
  updateMyProfile,
  type ClientSelfProfile,
} from "../../services/clientDashboardService";
import { getApiErrorMessage, getAuthErrorMessage } from "../../utils/errorMessage";
import { MAX_PROFILE_IMAGE_SIZE_BYTES, validateImageFile } from "../../utils/imageValidation";
import { TEXT_SIZE_OPTIONS, useTextSize } from "../../utils/textSize";
import { formatDateOnly } from "../../utils/money";

function peso(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function ProfileBanner({
  name,
  email,
  role,
  avatarUrl,
  onPhotoSelected,
  uploading,
}: {
  name: string;
  email: string;
  role: string;
  avatarUrl: string | null;
  onPhotoSelected?: (file: File) => void;
  uploading?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
      <div className="h-28 bg-gradient-to-r from-brand-800 via-brand-700 to-brand-900 sm:h-32" />
      <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-7">
        <div className="relative -mt-14 w-fit">
          <div className="rounded-full bg-white p-1.5 shadow-lg [&>*]:h-28 [&>*]:w-28 [&>*]:text-3xl">
            <Avatar name={name} avatarUrl={avatarUrl} size="lg" />
          </div>
          {onPhotoSelected && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              aria-label="Change photo"
              className="absolute bottom-1.5 right-1.5 inline-flex h-10 w-10 items-center justify-center rounded-full border-4 border-white bg-brand-700 text-white shadow hover:bg-brand-800"
            >
              <Camera className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <p className="truncate font-display text-2xl font-bold text-ink">{name}</p>
          <p className="truncate text-[0.95rem] text-slate-500">{email}</p>
          <span className="mt-1.5 inline-flex rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-semibold text-brand-800 ring-1 ring-brand-200">
            {role}
          </span>
        </div>
        {onPhotoSelected && (
          <div className="pb-1">
            <Button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}>
              <Camera size={16} /> {uploading ? "Uploading…" : "Change photo"}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) onPhotoSelected(file);
              }}
            />
          </div>
        )}
      </div>
      {onPhotoSelected && (
        <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500 sm:px-7">
          PNG, JPG or WebP up to 2MB. You can crop it before saving.
        </p>
      )}
    </section>
  );
}

export function AdminProfileSection() {
  const { updateAvatar, updateUser } = useAuth();
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [name, setName] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    getMyAdminProfile()
      .then((p) => {
        setProfile(p);
        setName(p.name);
      })
      .catch(() => setLoadError(true));
  }, []);

  if (loadError) return <Panel><p className="text-rose-600">Couldn't load your profile.</p></Panel>;
  if (!profile) return <LoadingSpinner label="Loading your profile…" />;

  const dirty = name.trim() !== profile.name;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { data } = await apiClient.patch<AdminProfile>("/admin/settings/me", { name: name.trim() });
      setProfile(data);
      setName(data.name);
      updateUser({ name: data.name });
      setSavedAt(Date.now());
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't save your name."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <ProfileBanner
        name={profile.name}
        email={profile.email}
        role="Administrator"
        avatarUrl={profile.avatar_url}
        uploading={uploading}
        onPhotoSelected={(file) => {
          const problem = validateImageFile(file, MAX_PROFILE_IMAGE_SIZE_BYTES);
          if (problem) {
            setPhotoError(problem);
            return;
          }
          setPhotoError(null);
          setCropSrc(URL.createObjectURL(file));
        }}
      />
      {photoError && <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{photoError}</p>}

      <Panel title="Personal details" description="Shown in the admin portal, messages and the activity log.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" value={name} maxLength={255} onChange={(e) => setName(e.target.value)} />
          <Field label="Username" value={profile.username} disabled hint="Used to sign in. Change it with the create_admin script." />
          <Field label="Email" value={profile.email} disabled className="sm:col-span-2" />
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <CheckCircle2 className={`h-4 w-4 ${profile.google_id ? "text-emerald-600" : "text-slate-300"}`} />
          {profile.google_id ? "Google sign-in is linked to this account." : "Google sign-in is not linked."}
        </div>
      </Panel>

      <SaveBar dirty={dirty} saving={saving} savedAt={savedAt} error={error} onSave={() => void save()} onDiscard={() => setName(profile.name)} />

      {cropSrc && (
        <ImageCropModal
          open
          imageSrc={cropSrc}
          title="Crop your photo"
          aspect={1}
          circular
          onCancel={() => {
            URL.revokeObjectURL(cropSrc);
            setCropSrc(null);
          }}
          onConfirm={async (file) => {
            setUploading(true);
            try {
              const updated = await uploadProfilePicture(file);
              setProfile(updated);
              updateAvatar(updated.avatar_url);
              setSavedAt(Date.now());
            } catch (err) {
              setPhotoError(
                isAxiosError(err) ? getApiErrorMessage(err, "Upload failed.") : "Upload failed.",
              );
            } finally {
              setUploading(false);
              URL.revokeObjectURL(cropSrc);
              setCropSrc(null);
            }
          }}
        />
      )}
    </div>
  );
}

export function ClientProfileSection() {
  const { user, updateUser } = useAuth();
  const [profile, setProfile] = useState<ClientSelfProfile | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMyProfile()
      .then((p) => {
        setProfile(p);
        setName(p.name);
        setPhone(p.phone_number ?? "");
      })
      .catch(() => setLoadError(true));
  }, []);

  if (loadError) return <Panel><p className="text-rose-600">Couldn't load your profile.</p></Panel>;
  if (!profile) return <LoadingSpinner label="Loading your profile…" />;

  const dirty = name.trim() !== profile.name || phone.trim() !== (profile.phone_number ?? "");

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMyProfile({ name: name.trim(), phone_number: phone.trim() });
      setProfile(updated);
      setName(updated.name);
      setPhone(updated.phone_number ?? "");
      updateUser({ name: updated.name });
      setSavedAt(Date.now());
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't save your profile."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <ProfileBanner name={profile.name} email={profile.email} role="Tenant" avatarUrl={profile.avatar_url ?? user?.avatar_url ?? null} />

      <Panel title="Personal details" description="The admin uses these to reach you.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required value={name} onChange={(e) => setName(e.target.value)} />
          <Field label="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09XX XXX XXXX" inputMode="tel" />
          <Field label="Email" value={profile.email} disabled className="sm:col-span-2" hint="Ask the admin if your email needs to change." />
        </div>
      </Panel>

      <Panel title="Rental details" description="Managed by the admin.">
        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            ["Room", profile.assigned_room ? `Room ${profile.assigned_room.room_number} · ${profile.assigned_room.type}` : "Not assigned"],
            ["Monthly rent", profile.monthly_rent != null ? peso(profile.monthly_rent) : "—"],
            ["Move-in date", formatDateOnly(profile.rental_start_date)],
            ["Move-out date", formatDateOnly(profile.move_out_date)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-slate-50 px-4 py-3">
              <dt className="text-sm text-slate-500">{label}</dt>
              <dd className="mt-0.5 font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {profile.assigned_room && (
          <Link to="/client/room" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:underline">
            <DoorOpen size={16} /> Open My Room
          </Link>
        )}
      </Panel>

      <SaveBar
        dirty={dirty}
        saving={saving}
        savedAt={savedAt}
        error={error}
        onSave={() => void save()}
        onDiscard={() => {
          setName(profile.name);
          setPhone(profile.phone_number ?? "");
        }}
      />
    </div>
  );
}

export function PasswordSection() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);

  // Mirrors the backend rule (app/core/security.py validate_password_strength).
  const categories = [/[a-z]/, /[A-Z]/, /\d/, /[^\w\s]/].filter((re) => re.test(next)).length;
  const checks = [
    { ok: next.length >= 8, label: "At least 8 characters" },
    { ok: categories >= 3, label: "3 of: lowercase, UPPERCASE, numbers, symbols" },
    { ok: next.length > 0 && next === confirm, label: "Both new passwords match" },
  ];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    if (next !== confirm) {
      setErrors({ confirm: "The new passwords don't match." });
      return;
    }
    setSaving(true);
    try {
      await changePassword(current, next);
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      const message = getAuthErrorMessage(err, "Couldn't change your password.");
      const status = isAxiosError(err) ? err.response?.status : undefined;
      setErrors(status === 401 ? { current: message } : { next: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionIntro icon={KeyRound} title="Password" description="Keep your account safe. You'll sign in again after changing it." tone="bg-amber-50 text-amber-600" />
      <Panel>
        <form onSubmit={submit} className="max-w-lg space-y-4">
          <div>
            <PasswordInput label="Current password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            {errors.current && <p className="mt-1 text-sm text-rose-600">{errors.current}</p>}
          </div>
          <div>
            <PasswordInput label="New password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            {errors.next && <p className="mt-1 text-sm text-rose-600">{errors.next}</p>}
          </div>
          <div>
            <PasswordInput label="Confirm new password" required minLength={8} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {errors.confirm && <p className="mt-1 text-sm text-rose-600">{errors.confirm}</p>}
          </div>
          <ul className="space-y-1.5 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
            {checks.map((check) => (
              <li key={check.label} className={`flex items-center gap-2 ${check.ok ? "text-emerald-700" : "text-slate-500"}`}>
                <CheckCircle2 className={`h-4 w-4 ${check.ok ? "text-emerald-600" : "text-slate-300"}`} /> {check.label}
              </li>
            ))}
          </ul>
          <Button type="submit" disabled={saving || !current || !next || !confirm}>
            {saving ? "Saving…" : "Change password"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}

export function DisplaySection() {
  const [size, setSize] = useTextSize();
  return (
    <div className="space-y-5">
      <SectionIntro icon={Type} title="Display" description="Make text bigger and easier to read on this device." tone="bg-sky-50 text-sky-600" />
      <Panel title="Text size" description="Applies to everything in E-Bayad on this device.">
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Text size">
          {TEXT_SIZE_OPTIONS.map((option, index) => {
            const active = size === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSize(option.value)}
                className={`rounded-2xl border-2 p-4 text-left transition ${active ? "border-brand-600 bg-brand-50/60" : "border-slate-200 hover:border-slate-300"}`}
              >
                <span className="block font-display font-bold text-ink" style={{ fontSize: `${1.25 + index * 0.3}rem` }}>
                  Aa
                </span>
                <span className="mt-2 block font-semibold text-ink">{option.label}</span>
                <span className="block text-sm text-slate-500">{option.hint}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-5 rounded-2xl border border-dashed border-slate-300 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Preview</p>
          <p className="mt-2 font-display text-lg font-semibold text-ink">Your November rent is due on Nov 20.</p>
          <p className="text-[0.95rem] text-slate-600">Pay online with GCash and upload your receipt — the admin will verify it.</p>
        </div>
      </Panel>
      <Panel>
        <p className="flex items-start gap-3 text-sm text-slate-600">
          <UserRound className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
          Tip: you can also change the text size anytime from your account menu (top right).
        </p>
      </Panel>
    </div>
  );
}
