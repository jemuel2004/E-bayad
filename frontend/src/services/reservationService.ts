import { apiClient } from "./apiClient";
import type { AuthUser } from "./authService";
import type { Room } from "./roomService";

export type ReservationStatus = "pending" | "approved" | "rejected" | "cancelled";

export type ReservationPaymentStatus = "submitted" | "verified" | "rejected" | "failed" | "reversed";

export interface ReservationPayment {
  id: number;
  amount: string;
  method: string | null;
  reference_number: string | null;
  proof_image_url: string;
  proof_submitted_at: string;
  status: ReservationPaymentStatus;
  proof_rejection_reason: string | null;
  verified_by: number | null;
  verified_at: string | null;
  /** What the admin actually received (null until approved). */
  recorded_amount: string | null;
}

export interface Reservation {
  id: number;
  // Null once an Admin has unlinked this reservation from a deleted room
  // (only ever possible for cancelled/rejected reservations) - the rest of
  // the reservation's history is preserved regardless.
  room_id: number | null;
  status: ReservationStatus;
  is_archived: boolean;
  move_in_date: string | null;
  notes: string | null;
  rejection_reason: string | null;
  created_at: string;
  room: Room | null;
  down_payment: ReservationPayment | null;
}

export interface AdminReservation extends Reservation {
  user: AuthUser;
  reviewed_by: number | null;
  reviewed_at: string | null;
}

export interface PaginatedReservations {
  items: AdminReservation[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export async function getDownPaymentAmount(): Promise<number> {
  const response = await apiClient.get<{ amount: number }>("/reservations/down-payment-amount");
  return response.data.amount;
}

export async function createReservation(
  roomId: number,
  moveInDate?: string,
  notes?: string
): Promise<Reservation> {
  const response = await apiClient.post<Reservation>("/reservations", {
    room_id: roomId,
    move_in_date: moveInDate ?? null,
    notes: notes ?? null,
  });
  return response.data;
}

export async function submitDownPayment(
  reservationId: number,
  input: { amount?: string; method?: string; referenceNumber?: string; file?: File }
): Promise<Reservation> {
  const formData = new FormData();
  if (input.amount) formData.append("amount", input.amount);
  if (input.method) formData.append("method", input.method);
  if (input.referenceNumber) formData.append("reference_number", input.referenceNumber);
  if (input.file) formData.append("file", input.file);

  const response = await apiClient.post<Reservation>(
    `/reservations/${reservationId}/down-payment`,
    formData,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return response.data;
}

export async function cancelReservation(reservationId: number): Promise<Reservation> {
  const response = await apiClient.post<Reservation>(`/reservations/${reservationId}/cancel`);
  return response.data;
}

export async function listMyReservations(): Promise<Reservation[]> {
  const response = await apiClient.get<Reservation[]>("/reservations/me");
  return response.data;
}

export interface ListAdminReservationsParams {
  page: number;
  pageSize?: number;
  status?: ReservationStatus;
  /** Archived reservations are excluded from every default/status view
   * unless this is explicitly set - matches the backend's default. */
  archived?: boolean;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function listAdminReservations(
  params: ListAdminReservationsParams
): Promise<PaginatedReservations> {
  const response = await apiClient.get<PaginatedReservations>("/admin/reservations", {
    params: {
      page: params.page,
      page_size: params.pageSize ?? 10,
      status: params.status,
      archived: params.archived ?? undefined,
      search: params.search || undefined,
      date_from: params.dateFrom || undefined,
      date_to: params.dateTo || undefined,
    },
  });
  return response.data;
}

export async function getAdminReservation(reservationId: number): Promise<AdminReservation> {
  const response = await apiClient.get<AdminReservation>(`/admin/reservations/${reservationId}`);
  return response.data;
}

export async function approveReservation(reservationId: number): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/approve`
  );
  return response.data;
}

export async function rejectReservation(
  reservationId: number,
  reason: string
): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/reject`,
    { reason }
  );
  return response.data;
}

export async function unlinkReservationRoom(reservationId: number): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/unlink-room`
  );
  return response.data;
}

export async function verifyPaymentProof(reservationId: number): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/verify-proof`
  );
  return response.data;
}

export async function rejectPaymentProof(
  reservationId: number,
  reason: string
): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/reject-proof`,
    { reason }
  );
  return response.data;
}

/** Relative API path for fetching a reservation's proof image through the
 * authenticated endpoint - never a public static URL. */
export function getProofImagePath(reservationId: number): string {
  return `/reservations/${reservationId}/proof-image`;
}

export interface ReservationDeletionCheck {
  can_delete: boolean;
  reason: string | null;
  is_approved: boolean;
  has_verified_payment: boolean;
  has_client_link: boolean;
}

export async function checkReservationDeletion(
  reservationId: number
): Promise<ReservationDeletionCheck> {
  const response = await apiClient.get<ReservationDeletionCheck>(
    `/admin/reservations/${reservationId}/deletion-check`
  );
  return response.data;
}

export async function deleteReservation(reservationId: number): Promise<void> {
  await apiClient.delete(`/admin/reservations/${reservationId}`);
}

export async function archiveReservation(reservationId: number): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/archive`
  );
  return response.data;
}

export async function reactivateReservation(reservationId: number): Promise<AdminReservation> {
  const response = await apiClient.post<AdminReservation>(
    `/admin/reservations/${reservationId}/reactivate`
  );
  return response.data;
}

export interface ApprovalAccount {
  user_id: number;
  username: string;
  email: string;
  created: boolean;
  email_status: "sent" | "failed" | "not_configured" | "skipped";
  email_error: string | null;
  temporary_password: string | null;
}

export interface ApprovePaymentResult {
  reservation: AdminReservation;
  account: ApprovalAccount;
  amount_received: string;
  total_room_payment: string;
  remaining_balance: string;
  payment_status: "unpaid" | "partially_paid" | "paid" | "overdue";
}

export async function approveReservationPayment(
  reservationId: number,
  body: { amount_received: string; method?: string | null; reference_number?: string | null },
): Promise<ApprovePaymentResult> {
  const { data } = await apiClient.post<ApprovePaymentResult>(
    `/admin/reservations/${reservationId}/approve-payment`,
    body,
    { timeout: 45_000 },
  );
  return data;
}
