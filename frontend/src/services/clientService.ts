import { apiClient } from "./apiClient";
import type { AuthUser } from "./authService";

export interface ClientProfile {
  phone_number: string | null;
  assigned_room_id: number | null;
  rental_start_date: string | null;
  monthly_rent: number | null;
  move_out_date: string | null;
  removal_reason: string | null;
}

export interface ClientDetail extends AuthUser {
  username: string | null;
  profile: ClientProfile | null;
  can_delete: boolean;
}

export interface PaginatedClients {
  items: ClientDetail[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export async function listClients(page: number, pageSize = 10): Promise<PaginatedClients> {
  const response = await apiClient.get<PaginatedClients>("/admin/clients", {
    params: { page, page_size: pageSize },
  });
  return response.data;
}

export interface ClientCreateInput {
  email: string;
  name?: string;
  username: string;
  password: string;
  phone_number?: string;
  assigned_room_id?: number;
  rental_start_date?: string;
  monthly_rent?: number;
  initial_balance?: number;
  approved_reservation_id?: number;
}

export async function createOrPromoteClient(input: ClientCreateInput): Promise<ClientDetail> {
  const response = await apiClient.post<ClientDetail>("/admin/clients", {
    email: input.email,
    name: input.name ?? null,
    username: input.username,
    password: input.password,
    phone_number: input.phone_number ?? null,
    assigned_room_id: input.assigned_room_id ?? null,
    rental_start_date: input.rental_start_date ?? null,
    monthly_rent: input.monthly_rent ?? null,
    initial_balance: input.initial_balance ?? null,
    approved_reservation_id: input.approved_reservation_id ?? null,
  });
  return response.data;
}

export interface ClientUpdateInput {
  name?: string;
  phone_number?: string;
  assigned_room_id?: number;
  rental_start_date?: string;
  monthly_rent?: number;
}

export async function updateClient(
  clientId: number,
  input: ClientUpdateInput
): Promise<ClientDetail> {
  const response = await apiClient.put<ClientDetail>(`/admin/clients/${clientId}`, {
    name: input.name ?? null,
    phone_number: input.phone_number ?? null,
    assigned_room_id: input.assigned_room_id ?? null,
    rental_start_date: input.rental_start_date ?? null,
    monthly_rent: input.monthly_rent ?? null,
  });
  return response.data;
}

export async function changeClientPassword(clientId: number, newPassword: string): Promise<void> {
  await apiClient.post(`/admin/clients/${clientId}/change-password`, {
    new_password: newPassword,
  });
}

export interface ResetPasswordResult {
  client: AuthUser;
  temporary_password: string;
}

export async function resetClientPassword(
  clientId: number,
  newPassword?: string
): Promise<ResetPasswordResult> {
  const response = await apiClient.post<ResetPasswordResult>(
    `/admin/clients/${clientId}/reset-password`,
    { new_password: newPassword ?? null }
  );
  return response.data;
}

export async function deactivateClient(clientId: number): Promise<ClientDetail> {
  const response = await apiClient.post<ClientDetail>(`/admin/clients/${clientId}/deactivate`);
  return response.data;
}

export async function reactivateClient(clientId: number): Promise<ClientDetail> {
  const response = await apiClient.post<ClientDetail>(`/admin/clients/${clientId}/reactivate`);
  return response.data;
}

export async function deleteClient(clientId: number): Promise<void> {
  await apiClient.delete(`/admin/clients/${clientId}`);
}

export const REMOVAL_REASONS = [
  "Moved Out",
  "Transferred to Another Room",
  "Rental Ended",
  "Reservation Cancelled",
  "Other",
] as const;

export interface CheckoutClientInput {
  roomId: number;
  reason: string;
  notes?: string;
  moveOutDate?: string;
}

export async function checkoutClient(
  clientId: number,
  input: CheckoutClientInput
): Promise<ClientDetail> {
  const response = await apiClient.post<ClientDetail>(`/admin/clients/${clientId}/checkout`, {
    room_id: input.roomId,
    reason: input.reason,
    notes: input.notes || undefined,
    move_out_date: input.moveOutDate || undefined,
  });
  return response.data;
}

export async function transferClient(clientId: number, newRoomId: number): Promise<ClientDetail> {
  const response = await apiClient.post<ClientDetail>(`/admin/clients/${clientId}/transfer`, {
    new_room_id: newRoomId,
  });
  return response.data;
}
