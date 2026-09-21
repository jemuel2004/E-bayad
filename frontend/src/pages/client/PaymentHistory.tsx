import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { StatusBadge } from "../../components/StatusBadge";
import { listMyPayments, type Payment, type PaymentStatus } from "../../services/clientDashboardService";

function formatCurrency(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function monthLabel(payment: Payment): string {
  if (payment.billing_month && payment.billing_year) {
    return new Date(payment.billing_year, payment.billing_month - 1, 1).toLocaleString(undefined, {
      month: "short",
      year: "numeric",
    });
  }
  return "—";
}

const FILTERS: { id: "all" | PaymentStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "paid", label: "Paid" },
  { id: "partially_paid", label: "Partial" },
  { id: "unpaid", label: "Unpaid" },
  { id: "overdue", label: "Overdue" },
];

export function PaymentHistory() {
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<"all" | PaymentStatus>("all");

  useEffect(() => {
    listMyPayments()
      .then(setPayments)
      .catch(() => setError(true));
  }, []);

  const filtered = useMemo(() => {
    if (!payments) return [];
    if (filter === "all") return payments;
    return payments.filter((p) => p.status === filter);
  }, [payments, filter]);

  if (error) {
    return (
      <EmptyState title="Unable to load payment history" description="Please try again shortly." />
    );
  }

  if (!payments) {
    return <LoadingSpinner label="Loading payment history..." />;
  }

  if (payments.length === 0) {
    return (
      <EmptyState
        title="No payment records yet"
        description="Your payment history will appear here once billing begins."
      />
    );
  }

  return (
    <div>
      <FadeIn>
        <h1 className="font-display text-2xl font-bold text-ink">Payment History</h1>
        <p className="mt-1 text-sm text-slate-500">
          Every billing period for your account, including partial payments.
        </p>
      </FadeIn>

      <FadeIn delay={60} className="mt-4 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              filter === item.id
                ? "bg-brand-600 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-brand-50"
            }`}
          >
            {item.label}
          </button>
        ))}
      </FadeIn>

      {filtered.length === 0 ? (
        <FadeIn className="mt-6">
          <EmptyState title="No matching records" description="Try another filter." />
        </FadeIn>
      ) : (
        <FadeIn delay={100} className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Paid On</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Billed</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((payment) => (
                  <tr key={payment.id} className="transition-colors hover:bg-brand-50/40">
                    <td className="px-4 py-3 font-medium text-slate-800">{monthLabel(payment)}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {payment.due_date
                        ? new Date(payment.due_date).toLocaleDateString()
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {payment.paid_at ? new Date(payment.paid_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{payment.method ?? "—"}</td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {formatCurrency(payment.amount)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatCurrency(payment.amount_paid)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={payment.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      )}
    </div>
  );
}
