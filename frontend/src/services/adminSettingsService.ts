import { apiClient } from "./apiClient";
import type { AuthUser } from "./authService";

export interface AdminProfile extends AuthUser {
  username: string;
}

export async function getMyAdminProfile(): Promise<AdminProfile> {
  const response = await apiClient.get<AdminProfile>("/admin/settings/me");
  return response.data;
}

export async function linkGoogleAccount(
  idToken: string,
  currentPassword: string
): Promise<AdminProfile> {
  const response = await apiClient.post<AdminProfile>("/admin/settings/link-google", {
    id_token: idToken,
    current_password: currentPassword,
  });
  return response.data;
}

export async function unlinkGoogleAccount(currentPassword: string): Promise<AdminProfile> {
  const response = await apiClient.post<AdminProfile>("/admin/settings/unlink-google", {
    current_password: currentPassword,
  });
  return response.data;
}

export async function uploadProfilePicture(file: File): Promise<AdminProfile> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post<AdminProfile>("/admin/settings/profile-picture", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export interface BrandingInfo {
  logo_url: string | null;
}

export async function getSiteLogo(): Promise<BrandingInfo> {
  const { data } = await apiClient.get<BrandingInfo>("/admin/settings/logo");
  return data;
}

export async function uploadSiteLogo(file: File): Promise<BrandingInfo> {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await apiClient.post<BrandingInfo>("/admin/settings/logo", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function resetSiteLogo(): Promise<BrandingInfo> {
  const { data } = await apiClient.delete<BrandingInfo>("/admin/settings/logo");
  return data;
}
