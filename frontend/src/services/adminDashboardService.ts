import { apiClient } from "./apiClient";

export interface DashboardAttentionItem {
  id: number;
  kind: string;
  title: string;
  subtitle: string | null;
  href: string;
  created_at: string | null;
}

export interface AdminDashboardSummary {
  pending_reservations: number;
  awaiting_proof_review: number;
  rent_payments_to_verify: number;
  active_clients: number;
  available_rooms: number;
  occupancy_rate: number;
  outstanding_balance: string;
  overdue_accounts: number;
  collected_this_month: string;
  expected_this_month: string;
  unread_notifications: number;
  attention_items: DashboardAttentionItem[];
}

export async function getAdminDashboard(): Promise<AdminDashboardSummary> {
  const { data } = await apiClient.get<AdminDashboardSummary>("/admin/dashboard");
  return data;
}
