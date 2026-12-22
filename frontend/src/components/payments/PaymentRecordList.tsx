import { Wallet } from "lucide-react";
import type { ClientPaymentRecord } from "../../services/clientDashboardService";
import { PAYMENT_SOURCE_LABELS } from "../../services/paymentService";
import { formatDateOnly, formatPeso } from "../../utils/money";

function period(month: number, year: number): string {
  return new Date(year, month - 1, 1).toLocaleString("en-PH", { month: "long", year: "numeric" });
}

/**
 * A tenant's recorded payments (read-only): down payment, online payments
 * the admin verified, cash the admin recorded. Corrections and reversals
 * are labelled so the tenant can see why a balance changed.
 */
export function PaymentRecordList({ records, emptyText }: { records: ClientPaymentRecord[]; emptyText: string }) {
  if (records.length === 0) {
    return <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-6 text-center text-[0.95rem] text-slate-500">{emptyText}</p>;
  }
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
      {records.map((record) => (
        <li key={record.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
          <span
            className={`mt-0.5 inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${
              record.is_reversed ? "bg-slate-100 text-slate-400" : "bg-emerald-50 text-emerald-600"
            }`}
          >
            <Wallet className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`font-semibold ${record.is_reversed ? "text-slate-400 line-through" : "text-ink"}`}>
                {formatPeso(record.amount)}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {PAYMENT_SOURCE_LABELS[record.source] ?? "Payment"}
              </span>
              {record.was_edited && !record.is_reversed && (
                <span
                  className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700"
                  title="The admin corrected this payment's details"
                >
                  Corrected by admin
                </span>
              )}
              {record.is_reversed && (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">Reversed</span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {formatDateOnly(record.payment_date)} · for {period(record.billing_month, record.billing_year)}
              {record.method && <> · {record.method}</>}
              {record.reference_number && <> · Ref {record.reference_number}</>}
            </p>
            {record.is_reversed && record.reversal_reason && (
              <p className="mt-0.5 text-sm text-rose-700">Not counted: {record.reversal_reason}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
