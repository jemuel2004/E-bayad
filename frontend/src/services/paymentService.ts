import { apiClient } from "./apiClient";

export type BillingStatus = "unpaid" | "partially_paid" | "paid" | "overdue";

export interface RecordedBy {
  id: number;
  name: string;
}

export interface PaymentEdit {
  id: number;
  old_amount: string;
  new_amount: string;
  old_payment_date: string;
  new_payment_date: string;
  old_method: string | null;
  new_method: string | null;
  old_reference: string | null;
  new_reference: string | null;
  reason: string;
  edited_by: RecordedBy | null;
  created_at: string;
}

export type PaymentSource = "manual" | "online" | "down_payment" | "mark_paid";

export interface PaymentTransaction {
  id: number;
  amount: string;
  payment_date: string;
  method: string | null;
  reference_number: string | null;
  note: string | null;
  recorded_by: RecordedBy;
  is_reversed: boolean;
  reversed_at: string | null;
  reversed_by_user_id: number | null;
  reversal_reason: string | null;
  created_at: string;
  source: PaymentSource;
  edits: PaymentEdit[];
}

export interface BillingRecordDetail {
  id: number;
  billing_month: number;
  billing_year: number;
  amount_due: string;
  due_date: string;
  status: BillingStatus;
  amount_paid: string;
  remaining_balance: string;
  transactions: PaymentTransaction[];
}

export interface ClientBillingHistory {
  client_id: number;
  client_name: string;
  email: string;
  username: string;
  room_number: string | null;
  monthly_rent: string | null;
  next_payment_date: string | null;
  total_due: string;
  total_paid: string;
  remaining_balance: string;
  billing_records: BillingRecordDetail[];
}

export interface PaymentAccount {
  client_id: number;
  client_name: string;
  username: string;
  room_id: number | null;
  room_number: string | null;
  monthly_rent: string | null;
  billing_record_id: number | null;
  due_date: string | null;
  amount_due: string;
  amount_paid: string;
  remaining_balance: string;
  status: BillingStatus | null;
  last_payment_date: string | null;
}

export interface PaginatedPaymentAccounts {
  items: PaymentAccount[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface PaymentSummary {
  total_expected_collection: string;
  total_collected_this_month: string;
  outstanding_balance: string;
  overdue_accounts: number;
  paid_clients: number;
  unpaid_clients: number;
}

export interface ListPaymentAccountsParams {
  page?: number;
  page_size?: number;
  month?: number;
  year?: number;
  status?: BillingStatus;
  search?: string;
}

export interface RecordPaymentPayload {
  amount: number;
  payment_date: string;
  method?: string | null;
  reference_number?: string | null;
  note?: string | null;
}

export async function listPaymentAccounts(
  params: ListPaymentAccountsParams
): Promise<PaginatedPaymentAccounts> {
  const response = await apiClient.get<PaginatedPaymentAccounts>("/admin/payments", { params });
  return response.data;
}

export async function getPaymentSummary(
  month?: number,
  year?: number
): Promise<PaymentSummary> {
  const response = await apiClient.get<PaymentSummary>("/admin/payments/summary", {
    params: { month, year },
  });
  return response.data;
}

export async function getClientBillingHistory(clientId: number): Promise<ClientBillingHistory> {
  const response = await apiClient.get<ClientBillingHistory>(
    `/admin/payments/clients/${clientId}`
  );
  return response.data;
}

export async function recordPayment(
  billingId: number,
  payload: RecordPaymentPayload
): Promise<PaymentTransaction> {
  const response = await apiClient.post<PaymentTransaction>(
    `/admin/payments/billing/${billingId}/payments`,
    payload
  );
  return response.data;
}

export async function markAsPaid(
  billingId: number,
  method?: string | null
): Promise<PaymentTransaction> {
  const response = await apiClient.post<PaymentTransaction>(
    `/admin/payments/billing/${billingId}/mark-paid`,
    { method }
  );
  return response.data;
}

export async function reversePayment(transactionId: number, reason: string): Promise<void> {
  await apiClient.post(`/admin/payments/transactions/${transactionId}/reverse`, { reason });
}

export async function generateBilling(
  month?: number,
  year?: number
): Promise<{ created: number }> {
  const response = await apiClient.post<{ created: number }>(
    "/admin/payments/generate-billing",
    null,
    { params: { month, year } }
  );
  return response.data;
}

export interface EditPaymentInput {
  amount: string;
  payment_date: string;
  method?: string | null;
  reference_number?: string | null;
  reason: string;
}

export async function editPayment(
  transactionId: number,
  input: EditPaymentInput,
): Promise<PaymentTransaction> {
  const { data } = await apiClient.patch<PaymentTransaction>(
    `/admin/payments/transactions/${transactionId}`,
    input,
  );
  return data;
}

export const PAYMENT_SOURCE_LABELS: Record<string, string> = {
  down_payment: "Down payment",
  online: "Online payment",
  manual: "Recorded by admin",
  mark_paid: "Marked as paid",
};
