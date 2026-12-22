import { apiClient } from "./apiClient";

export type Basemap = "streets" | "satellite" | "hybrid" | "terrain" | "light" | "dark";

export interface ContactSettings {
  business_name: string;
  owner_name: string;
  email: string;
  phone: string;
  address: string;
  office_hours: string;
  facebook_label: string;
  facebook_url: string;
  maps_url: string;
}

export interface LocationSettings {
  is_pinned: boolean;
  latitude: number;
  longitude: number;
  zoom: number;
  default_basemap: Basemap;
  landmarks: string;
}

export interface PaymentSettings {
  reservation_fee: string;
  gcash_name: string;
  gcash_number: string;
  gcash_qr_url: string | null;
  maya_name: string;
  maya_number: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_number: string;
  accept_cash: boolean;
  instructions: string;
}

export interface PublicPaymentInfo extends PaymentSettings {
  online_methods: string[];
}

export interface MessagingSettings {
  community_group_name: string;
  client_direct_messages: boolean;
  allow_video_uploads: boolean;
  allow_calls: boolean;
}

export interface PublicSiteSettings {
  contact: ContactSettings;
  location: LocationSettings;
  payment: PublicPaymentInfo;
}

export interface AdminSiteSettings {
  contact: ContactSettings;
  location: LocationSettings;
  payment: PaymentSettings;
  messaging: MessagingSettings;
}

export async function getPublicSiteSettings(): Promise<PublicSiteSettings> {
  const { data } = await apiClient.get<PublicSiteSettings>("/site-settings");
  return data;
}

export async function getAdminSiteSettings(): Promise<AdminSiteSettings> {
  const { data } = await apiClient.get<AdminSiteSettings>("/admin/site-settings");
  return data;
}

export async function saveContactSettings(body: ContactSettings): Promise<ContactSettings> {
  const { data } = await apiClient.put<ContactSettings>("/admin/site-settings/contact", body);
  return data;
}

export async function saveLocationSettings(body: LocationSettings): Promise<LocationSettings> {
  const { data } = await apiClient.put<LocationSettings>("/admin/site-settings/location", body);
  return data;
}

export async function savePaymentSettings(body: PaymentSettings): Promise<PaymentSettings> {
  const { data } = await apiClient.put<PaymentSettings>("/admin/site-settings/payment", body);
  return data;
}

export async function saveMessagingSettings(body: MessagingSettings): Promise<MessagingSettings> {
  const { data } = await apiClient.put<MessagingSettings>("/admin/site-settings/messaging", body);
  return data;
}

export async function uploadPaymentQr(file: File): Promise<PaymentSettings> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await apiClient.post<PaymentSettings>("/admin/site-settings/payment/qr", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function removePaymentQr(): Promise<PaymentSettings> {
  const { data } = await apiClient.delete<PaymentSettings>("/admin/site-settings/payment/qr");
  return data;
}

/** tel: link from a human-formatted Philippine number like "(+63) 912 345 6789". */
export function phoneHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

export interface EmailLogEntry {
  to_email: string;
  kind: string;
  status: "sent" | "failed" | "not_configured";
  error: string | null;
  created_at: string;
}

export interface EmailSettingsStatus {
  configured: boolean;
  host: string | null;
  port: number;
  security: string;
  from_email: string | null;
  from_name: string;
  login_url: string;
  recent: EmailLogEntry[];
}

export async function getEmailStatus(): Promise<EmailSettingsStatus> {
  const { data } = await apiClient.get<EmailSettingsStatus>("/admin/site-settings/email");
  return data;
}

export async function sendTestEmail(
  to?: string,
): Promise<{ to: string; status: string; error: string | null }> {
  const { data } = await apiClient.post<{ to: string; status: string; error: string | null }>(
    "/admin/site-settings/email/test",
    { to: to || null },
    { timeout: 45_000 },
  );
  return data;
}
