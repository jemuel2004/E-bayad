import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Receipt } from "lucide-react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { StatusBadge } from "../../components/StatusBadge";
import { listMyPayments, type Payment } from "../../services/clientDashboardService";

const DUE_STATUSES = new Set(["unpaid", "partially_paid", "overdue"]);

function formatCurrency(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function monthLabel(payment: Payment): string {
  if (payment.billing_month && payment.billing_year) {
    return new Date(payment.billing_year, payment.billing_month - 1, 1).toLocaleString(undefined, {
      month: "long",
      year: "numeric",
    });
  }
  return payment.due_date
    ? new Date(payment.due_date).toLocaleString(undefined, { month: "long", year: "numeric" })
    : "Billing period";
}

export function MyPayments() {
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    listMyPayments()
      .then(setPayments)
      .catch(() => setError(true));
  }, []);

  const due = useMemo(
    () => (payments ?? []).filter((p) => DUE_STATUSES.has(p.status)),
    [payments],
  );

  const selected = due.find((p) => p.id === selectedId) ?? due[0] ?? null;

  if (error) {
    return (
      <EmptyState title="Unable to load payments" description="Please try again shortly." />
    );
  }

  if (!payments) {
    return <LoadingSpinner label="Loading your payments..." />;
  }

  if (due.length === 0) {
    return (
      <FadeIn>
        <EmptyState
          title="No payments due"
          description="You're all caught up — nothing owed right now."
        />
        <div className="mt-4 text-center">
          <Link to="/client/payment-history">
            <Button variant="secondary">
              <Receipt size={16} /> View payment history
            </Button>
          </Link>
        </div>
      </FadeIn>
    );
  }

  const totalRemaining = due.reduce((sum, p) => sum + p.remaining, 0);

  return (
    <div>
      <FadeIn>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">My Payments</h1>
            <p className="mt-1 text-sm text-slate-500">
              Outstanding bills for your stay. Settle with the boarding house office / admin.
            </p>
          </div>
          <Link to="/client/payment-history">
            <Button variant="secondary">
              <Receipt size={16} /> History
            </Button>
          </Link>
        </div>
      </FadeIn>

      <FadeIn delay={60} className="mt-6">
        <Card className="border-amber-200 bg-amber-50/70">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold text-amber-900">
                {formatCurrency(totalRemaining)} remaining across {due.length} bill
                {due.length === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-sm text-amber-800">
                Payments are recorded by the admin after you pay (cash, GCash, bank, etc.). This
                page shows what you still owe.
              </p>
            </div>
          </div>
        </Card>
      </FadeIn>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <FadeIn delay={100} className="lg:col-span-2">
          <div className="space-y-2">
            {due.map((payment) => {
              const active = (selected?.id ?? due[0]?.id) === payment.id;
              return (
                <button
                  key={payment.id}
                  type="button"
                  onClick={() => setSelectedId(payment.id)}
                  className={`w-full rounded-xl border px-4 py-3 text-left transition-all ${
                    active
                      ? "border-brand-400 bg-brand-50 shadow-sm"
                      : "border-slate-200 bg-white hover:border-brand-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-ink">{monthLabel(payment)}</p>
                    <StatusBadge status={payment.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    Due {payment.due_date ? new Date(payment.due_date).toLocaleDateString() : "—"}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-rose-700">
                    {formatCurrency(payment.remaining)} left
                  </p>
                </button>
              );
            })}
          </div>
        </FadeIn>

        <FadeIn delay={140} className="lg:col-span-3">
          {selected && (
            <Card className="border-brand-100">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    {monthLabel(selected)}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Due date:{" "}
                    {selected.due_date
                      ? new Date(selected.due_date).toLocaleDateString()
                      : "—"}
                  </p>
                </div>
                <StatusBadge status={selected.status} />
              </div>

              <dl className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 px-4 py-3">
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Amount due
                  </dt>
                  <dd className="mt-1 font-display text-lg font-bold text-ink">
                    {formatCurrency(selected.amount)}
                  </dd>
                </div>
                <div className="rounded-xl bg-brand-50 px-4 py-3">
                  <dt className="text-xs font-medium uppercase tracking-wide text-brand-700">
                    Paid so far
                  </dt>
                  <dd className="mt-1 font-display text-lg font-bold text-brand-800">
                    {formatCurrency(selected.amount_paid)}
                  </dd>
                </div>
                <div className="rounded-xl bg-rose-50 px-4 py-3">
                  <dt className="text-xs font-medium uppercase tracking-wide text-rose-700">
                    Remaining
                  </dt>
                  <dd className="mt-1 font-display text-lg font-bold text-rose-800">
                    {formatCurrency(selected.remaining)}
                  </dd>
                </div>
              </dl>

              {selected.method && (
                <p className="mt-4 text-sm text-slate-600">
                  Last recorded method: <span className="font-medium">{selected.method}</span>
                </p>
              )}
            </Card>
          )}
        </FadeIn>
      </div>
    </div>
  );
}
