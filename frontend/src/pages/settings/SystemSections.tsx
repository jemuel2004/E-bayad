import { CreditCard, Image as ImageIcon, MessageCircle, Palette, PhoneCall, QrCode, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../../components/Button";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { SiteLogoUploader } from "../../components/SiteLogoUploader";
import { Field, Panel, SaveBar, SectionIntro, TextArea, Toggle, useSettingsForm } from "../../components/settings/SettingsUI";
import { useSiteSettings } from "../../context/SiteSettingsContext";
import {
  getAdminSiteSettings,
  removePaymentQr,
  saveContactSettings,
  saveMessagingSettings,
  savePaymentSettings,
  uploadPaymentQr,
  type ContactSettings,
  type MessagingSettings,
  type PaymentSettings,
} from "../../services/siteSettingsService";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { resolveImageUrl } from "../../utils/imageUrl";
import { validateImageFile } from "../../utils/imageValidation";

const saveError = (err: unknown) => getApiErrorMessage(err, "Couldn't save. Check the highlighted fields and try again.");

export function BrandingSection() {
  return (
    <div className="space-y-5">
      <SectionIntro icon={Palette} title="Branding" description="The logo shown on the public site and in both portals." tone="bg-rose-50 text-rose-500" />
      <Panel title="Site logo" description="Square images look best. You can crop it before saving.">
        <SiteLogoUploader />
      </Panel>
    </div>
  );
}

export function ContactSection() {
  const { refresh } = useSiteSettings();
  const form = useSettingsForm<ContactSettings>(
    async () => (await getAdminSiteSettings()).contact,
    async (value) => {
      const saved = await saveContactSettings(value);
      void refresh();
      return saved;
    },
  );
  const { draft, update } = form;

  if (form.loadError) return <Panel><p className="text-rose-600">Couldn't load contact details.</p></Panel>;
  if (!draft) return <LoadingSpinner label="Loading…" />;

  return (
    <div className="space-y-5">
      <SectionIntro
        icon={PhoneCall}
        title="Contact info"
        description="Shown on the Contact and Location pages, in the footer, and used by the AI assistant. Update it here whenever it changes — no code edits needed."
        tone="bg-emerald-50 text-emerald-600"
      />
      <Panel title="Boarding house">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Boarding house name" value={draft.business_name} maxLength={120} placeholder="e.g. Vitanzos Boarding House" onChange={(e) => update({ business_name: e.target.value })} />
          <Field label="Owner / manager" value={draft.owner_name} maxLength={120} onChange={(e) => update({ owner_name: e.target.value })} />
          <Field label="Address" value={draft.address} maxLength={255} placeholder="Purok, barangay, town, province" className="sm:col-span-2" onChange={(e) => update({ address: e.target.value })} />
          <Field label="Office hours" value={draft.office_hours} maxLength={120} placeholder="e.g. Mon–Sat, 8:00 AM – 6:00 PM" className="sm:col-span-2" onChange={(e) => update({ office_hours: e.target.value })} />
        </div>
      </Panel>
      <Panel title="How people reach you">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" value={draft.phone} maxLength={40} inputMode="tel" placeholder="(+63) 9XX XXX XXXX" onChange={(e) => update({ phone: e.target.value })} />
          <Field label="Email" type="email" value={draft.email} maxLength={255} placeholder="name@example.com" onChange={(e) => update({ email: e.target.value })} />
          <Field label="Facebook name" value={draft.facebook_label} maxLength={120} placeholder="Page or profile name" onChange={(e) => update({ facebook_label: e.target.value })} />
          <Field label="Facebook link" value={draft.facebook_url} maxLength={512} placeholder="https://facebook.com/…" onChange={(e) => update({ facebook_url: e.target.value })} />
          <Field
            label="Google Maps link (optional)"
            value={draft.maps_url}
            maxLength={512}
            placeholder="https://maps.app.goo.gl/…"
            hint="Used as a fallback until you pin the exact spot in Location & map."
            className="sm:col-span-2"
            onChange={(e) => update({ maps_url: e.target.value })}
          />
        </div>
      </Panel>
      <SaveBar dirty={form.dirty} saving={form.saving} savedAt={form.savedAt} error={form.error} onSave={() => void form.submit(saveError)} onDiscard={form.discard} />
    </div>
  );
}

export function PaymentsSection() {
  const { refresh } = useSiteSettings();
  const form = useSettingsForm<PaymentSettings>(
    async () => (await getAdminSiteSettings()).payment,
    async (value) => {
      const saved = await savePaymentSettings(value);
      void refresh();
      return saved;
    },
  );
  const { draft, update } = form;
  const qrInput = useRef<HTMLInputElement>(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  if (form.loadError) return <Panel><p className="text-rose-600">Couldn't load payment settings.</p></Panel>;
  if (!draft) return <LoadingSpinner label="Loading…" />;

  async function handleQr(file: File) {
    const problem = validateImageFile(file);
    if (problem) {
      setQrError(problem);
      return;
    }
    setQrBusy(true);
    setQrError(null);
    try {
      const saved = await uploadPaymentQr(file);
      form.setOriginal((o) => (o ? { ...o, gcash_qr_url: saved.gcash_qr_url } : o));
      form.setDraft((d) => (d ? { ...d, gcash_qr_url: saved.gcash_qr_url } : d));
      void refresh();
    } catch (err) {
      setQrError(getApiErrorMessage(err, "Couldn't upload the QR code."));
    } finally {
      setQrBusy(false);
    }
  }

  async function removeQr() {
    setQrBusy(true);
    try {
      await removePaymentQr();
      form.setOriginal((o) => (o ? { ...o, gcash_qr_url: null } : o));
      form.setDraft((d) => (d ? { ...d, gcash_qr_url: null } : d));
      void refresh();
    } finally {
      setQrBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionIntro
        icon={CreditCard}
        title="Payment methods"
        description="Where tenants and visitors send money. These details appear on the payment forms, so people always see the right account."
        tone="bg-violet-50 text-violet-600"
      />

      <Panel title="Reservation fee" description="Paid by visitors when they reserve a room.">
        <Field
          label="Amount (₱)"
          type="number"
          min={0}
          step="0.01"
          value={draft.reservation_fee}
          onChange={(e) => update({ reservation_fee: e.target.value })}
          className="max-w-xs"
          hint="Changing this only affects new reservations."
        />
      </Panel>

      <Panel title="GCash">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <div className="grid content-start gap-4">
            <Field label="Account name" value={draft.gcash_name} maxLength={120} onChange={(e) => update({ gcash_name: e.target.value })} />
            <Field label="GCash number" value={draft.gcash_number} maxLength={40} inputMode="tel" placeholder="09XX XXX XXXX" onChange={(e) => update({ gcash_number: e.target.value })} />
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-700">QR code</p>
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50">
              {draft.gcash_qr_url ? (
                <img src={resolveImageUrl(draft.gcash_qr_url) ?? ""} alt="GCash QR code" className="h-full w-full object-contain" />
              ) : (
                <QrCode className="h-10 w-10 text-slate-300" />
              )}
            </div>
            <div className="mt-2 flex gap-2">
              <Button type="button" variant="secondary" className="flex-1 px-2" disabled={qrBusy} onClick={() => qrInput.current?.click()}>
                <Upload size={14} /> {draft.gcash_qr_url ? "Replace" : "Upload"}
              </Button>
              {draft.gcash_qr_url && (
                <Button type="button" variant="secondary" className="px-2.5" disabled={qrBusy} onClick={() => void removeQr()} aria-label="Remove QR code">
                  <Trash2 size={14} />
                </Button>
              )}
            </div>
            <input
              ref={qrInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleQr(file);
              }}
            />
            {qrError && <p className="mt-1 text-sm text-rose-600">{qrError}</p>}
          </div>
        </div>
      </Panel>

      <Panel title="Maya" description="Leave blank if you don't accept Maya.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account name" value={draft.maya_name} maxLength={120} onChange={(e) => update({ maya_name: e.target.value })} />
          <Field label="Maya number" value={draft.maya_number} maxLength={40} inputMode="tel" onChange={(e) => update({ maya_number: e.target.value })} />
        </div>
      </Panel>

      <Panel title="Bank transfer" description="Leave blank if you don't accept bank transfers.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Bank" value={draft.bank_name} maxLength={120} placeholder="e.g. BDO, Landbank" onChange={(e) => update({ bank_name: e.target.value })} />
          <Field label="Account name" value={draft.bank_account_name} maxLength={120} onChange={(e) => update({ bank_account_name: e.target.value })} />
          <Field label="Account number" value={draft.bank_account_number} maxLength={60} onChange={(e) => update({ bank_account_number: e.target.value })} />
        </div>
      </Panel>

      <Panel title="Other options">
        <div className="space-y-4">
          <Toggle label="Accept cash at the office" description="Tenants can also pay in person; you record it in Payment Management." checked={draft.accept_cash} onChange={(value) => update({ accept_cash: value })} />
          <TextArea
            label="Payment instructions (optional)"
            rows={3}
            maxLength={1000}
            value={draft.instructions}
            placeholder="e.g. Pay on or before your due date. Write your room number in the GCash message."
            onChange={(e) => update({ instructions: e.target.value })}
          />
        </div>
      </Panel>

      <SaveBar dirty={form.dirty} saving={form.saving} savedAt={form.savedAt} error={form.error} onSave={() => void form.submit(saveError)} onDiscard={form.discard} />
    </div>
  );
}

export function MessagingSection() {
  const form = useSettingsForm<MessagingSettings>(
    async () => (await getAdminSiteSettings()).messaging,
    saveMessagingSettings,
  );
  const { draft, update } = form;

  if (form.loadError) return <Panel><p className="text-rose-600">Couldn't load messaging settings.</p></Panel>;
  if (!draft) return <LoadingSpinner label="Loading…" />;

  return (
    <div className="space-y-5">
      <SectionIntro
        icon={MessageCircle}
        title="Messaging"
        description="Rules for the in-app chat between tenants and admins."
        tone="bg-sky-50 text-sky-600"
      />
      <Panel title="Community group" description="Every current tenant and admin is added automatically. Moved-out tenants are removed.">
        <Field label="Group name" value={draft.community_group_name} maxLength={120} onChange={(e) => update({ community_group_name: e.target.value })} />
      </Panel>
      <Panel title="What people can do">
        <div className="space-y-3">
          <Toggle
            label="Tenants can message each other privately"
            description="When off, tenants can message admins directly and talk to each other only in groups you manage."
            checked={draft.client_direct_messages}
            onChange={(value) => update({ client_direct_messages: value })}
          />
          <Toggle label="Allow video uploads" description="Photos, voice messages and documents are always allowed." checked={draft.allow_video_uploads} onChange={(value) => update({ allow_video_uploads: value })} />
          <Toggle label="Allow voice & video calls" checked={draft.allow_calls} onChange={(value) => update({ allow_calls: value })} />
        </div>
      </Panel>
      <Panel>
        <p className="flex items-start gap-3 text-sm text-slate-600">
          <ImageIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
          Photos are automatically cleaned of location data before they're shared. Admins can remove any message and mute members in groups.
        </p>
      </Panel>
      <SaveBar dirty={form.dirty} saving={form.saving} savedAt={form.savedAt} error={form.error} onSave={() => void form.submit(saveError)} onDiscard={form.discard} />
    </div>
  );
}
