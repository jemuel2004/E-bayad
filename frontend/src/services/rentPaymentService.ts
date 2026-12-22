import { apiClient } from "./apiClient";

export type RentPaymentStatus = "submitted" | "verified" | "rejected";

export interface RentPaymentSubmission {
  id: number;
  billing_record_id: number;
  billing_month: number;
  billing_year: number;
  amount_due: string;
  amount: string;
  method: string;
  reference_number: string | null;
  note: string | null;
  status: RentPaymentStatus;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  proof_url: string;
  client: { id: number; name: string; avatar_url: string | null; room_number: string | null } | null;
}

/** Fired after an admin verifies/rejects, so the sidebar badge refreshes. */
export const RENT_PAYMENTS_CHANGED = "ebayad:rent-payments-changed";

export function notifyRentPaymentsChanged() {
  window.dispatchEvent(new Event(RENT_PAYMENTS_CHANGED));
}

export async function submitRentPayment(
  billingId: number,
  body: { amount: string; method: string; reference_number: string; note?: string; file: File },
): Promise<RentPaymentSubmission> {
  const form = new FormData();
  form.append("amount", body.amount);
  form.append("method", body.method);
  form.append("reference_number", body.reference_number);
  if (body.note) form.append("note", body.note);
  form.append("file", body.file);
  const { data } = await apiClient.post<RentPaymentSubmission>(
    `/client/payments/${billingId}/submit`,
    form,
    { headers: { "Content-Type": "multipart/form-data" }, timeout: 60_000 },
  );
  return data;
}

export async function listMyRentSubmissions(): Promise<RentPaymentSubmission[]> {
  const { data } = await apiClient.get<RentPaymentSubmission[]>("/client/payment-submissions");
  return data;
}

export async function listRentSubmissions(
  status?: RentPaymentStatus,
): Promise<{ items: RentPaymentSubmission[]; total: number }> {
  const { data } = await apiClient.get<{ items: RentPaymentSubmission[]; total: number }>(
    "/admin/payments/submissions",
    { params: { status, limit: 100 } },
  );
  return data;
}

export async function countPendingRentPayments(): Promise<number> {
  const { data } = await apiClient.get<{ pending: number }>("/admin/payments/submissions/count");
  return data.pending;
}

export async function verifyRentSubmission(id: number, amount?: string): Promise<RentPaymentSubmission> {
  const { data } = await apiClient.post<RentPaymentSubmission>(
    `/admin/payments/submissions/${id}/verify`,
    amount ? { amount } : {},
  );
  return data;
}

export async function rejectRentSubmission(id: number, reason: string): Promise<RentPaymentSubmission> {
  const { data } = await apiClient.post<RentPaymentSubmission>(
    `/admin/payments/submissions/${id}/reject`,
    { reason },
  );
  return data;
}
