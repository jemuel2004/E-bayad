import { apiClient } from "./apiClient";
import type { ReservationStatus } from "./reservationService";
import type { Room } from "./roomService";

export type PaymentStatus = "unpaid" | "partially_paid" | "overdue" | "paid";

export interface Payment {
  id: number;
  amount: number;
  amount_paid: number;
  remaining: number;
  method: string | null;
  status: PaymentStatus;
  due_date: string | null;
  paid_at: string | null;
  billing_month: number | null;
  billing_year: number | null;
}

export interface ClientDashboardSummary {
  assigned_room: Room | null;
  reservation_status: ReservationStatus | null;
  monthly_rent: number | null;
  total_due: number;
  total_paid: number;
  remaining_balance: number;
  next_payment_due_date: string | null;
  unread_notifications: number;
}

export interface ClientSelfProfile {
  id: number;
  email: string;
  name: string;
  avatar_url: string | null;
  status: string;
  phone_number: string | null;
  rental_start_date: string | null;
  monthly_rent: number | null;
  assigned_room: Room | null;
  move_out_date: string | null;
}

export interface ClientSelfProfileUpdate {
  name?: string;
  phone_number?: string;
}

export async function getDashboardSummary(): Promise<ClientDashboardSummary> {
  const response = await apiClient.get<ClientDashboardSummary>("/client/dashboard");
  return response.data;
}

export async function listMyPayments(): Promise<Payment[]> {
  const response = await apiClient.get<Payment[]>("/client/payments");
  return response.data;
}

export async function getMyProfile(): Promise<ClientSelfProfile> {
  const response = await apiClient.get<ClientSelfProfile>("/client/profile");
  return response.data;
}

export async function updateMyProfile(
  body: ClientSelfProfileUpdate,
): Promise<ClientSelfProfile> {
  const response = await apiClient.patch<ClientSelfProfile>("/client/profile", body);
  return response.data;
}
