import { apiClient } from "./apiClient";

export type UserRole = "admin" | "visitor" | "client";
export type UserStatus = "pending" | "approved" | "rejected" | "deactivated";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  google_id: string | null;
  must_change_password: boolean;
}

export interface LoginResult {
  access_token: string;
  user: Omit<AuthUser, "must_change_password">;
  must_change_password: boolean;
}

export async function loginWithGoogle(idToken: string): Promise<LoginResult> {
  const response = await apiClient.post<LoginResult>("/auth/google", { id_token: idToken });
  return response.data;
}

export async function loginWithCredentials(
  username: string,
  password: string
): Promise<LoginResult> {
  const response = await apiClient.post<LoginResult>("/auth/login", { username, password });
  return response.data;
}

export async function refreshSession(): Promise<LoginResult> {
  const response = await apiClient.post<LoginResult>("/auth/refresh");
  return response.data;
}

export async function logout(): Promise<void> {
  await apiClient.post("/auth/logout");
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiClient.post("/auth/change-password", {
    current_password: currentPassword,
    new_password: newPassword,
  });
}
