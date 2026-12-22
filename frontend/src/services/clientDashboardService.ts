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
  /** Online payments sent by the client that the admin hasn't verified yet. */
  pending_amount: number;
}

export interface ClientPaymentRecord {
  id: number;
  amount: number;
  payment_date: string;
  method: string | null;
  reference_number: string | null;
  source: string;
  billing_month: number;
  billing_year: number;
  is_reversed: boolean;
  reversal_reason: string | null;
  was_edited: boolean;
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
  /** Overall: paid | partially_paid | unpaid | none (no bills yet). */
  payment_status: "paid" | "partially_paid" | "unpaid" | "none";
  has_overdue: boolean;
  /** Set by the admin; null = not scheduled yet. */
  next_payment_date: string | null;
  recent_payments: ClientPaymentRecord[];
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

export async function listMyPaymentTransactions(): Promise<ClientPaymentRecord[]> {
  const { data } = await apiClient.get<ClientPaymentRecord[]>("/client/payment-transactions");
  return data;
}
