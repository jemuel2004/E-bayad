import { apiClient } from "./apiClient";

export interface OccupancyReportSummary {
  total_rooms: number;
  available_rooms: number;
  partially_occupied_rooms: number;
  full_rooms: number;
  reserved_rooms: number;
  total_capacity: number;
  current_occupants: number;
  remaining_slots: number;
  occupancy_rate: number;
}

export interface PaymentReportSummary {
  month: number;
  year: number;
  total_expected: string;
  total_collected: string;
  outstanding_balance: string;
  overdue_accounts: number;
  paid_clients: number;
  unpaid_clients: number;
  collection_rate: number;
}

export interface ReservationReportCounts {
  pending: number;
  approved: number;
  rejected: number;
  cancelled: number;
  total: number;
}

export interface AdminReportSummary {
  occupancy: OccupancyReportSummary;
  payments: PaymentReportSummary;
  reservations: ReservationReportCounts;
  active_clients: number;
}

export async function getAdminReportSummary(
  month?: number,
  year?: number,
): Promise<AdminReportSummary> {
  const { data } = await apiClient.get<AdminReportSummary>("/admin/reports/summary", {
    params: { month, year },
  });
  return data;
}
