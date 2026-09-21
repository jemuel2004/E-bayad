import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import {
  getAdminReportSummary,
  type AdminReportSummary,
} from "../../services/adminReportsService";

function formatCurrency(amount: string | number): string {
  const n = typeof amount === "string" ? Number(amount) : amount;
  return `₱${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function Reports() {
  const now = useMemo(() => new Date(), []);
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [report, setReport] = useState<AdminReportSummary | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(false);
    getAdminReportSummary(month, year)
      .then(setReport)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [month, year, reloadToken]);

  const years = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];

  return (
    <div>
      <FadeIn>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">Reports</h1>
            <p className="mt-1 text-sm text-slate-500">
              Occupancy, collections, and reservation totals for your boarding house.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              {MONTHS.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </FadeIn>

      {loading && (
        <div className="mt-10">
          <LoadingSpinner label="Loading reports..." />
        </div>
      )}

      {error && !loading && (
        <FadeIn className="mt-6">
          <Card>
            <p className="text-sm text-red-600">Unable to load reports. Please try again.</p>
            <Button className="mt-3" onClick={() => setReloadToken((t) => t + 1)}>
              Retry
            </Button>
          </Card>
        </FadeIn>
      )}

      {!loading && !error && report && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Occupancy rate",
                value: `${report.occupancy.occupancy_rate}%`,
                detail: `${report.occupancy.current_occupants} / ${report.occupancy.total_capacity} slots`,
              },
              {
                label: "Collection rate",
                value: `${report.payments.collection_rate}%`,
                detail: `${MONTHS[report.payments.month - 1]} ${report.payments.year}`,
              },
              {
                label: "Active clients",
                value: String(report.active_clients),
                detail: "Currently assigned to rooms",
              },
              {
                label: "Reservations (all)",
                value: String(report.reservations.total),
                detail: `${report.reservations.pending} pending`,
              },
            ].map((card, i) => (
              <FadeIn key={card.label} delay={i * 60}>
                <Card className="border-brand-100">
                  <p className="text-sm text-slate-500">{card.label}</p>
                  <p className="mt-2 font-display text-2xl font-bold text-ink">{card.value}</p>
                  <p className="mt-1 text-xs text-slate-500">{card.detail}</p>
                </Card>
              </FadeIn>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <FadeIn delay={100}>
              <Card className="h-full border-brand-100">
                <h2 className="font-display text-lg font-semibold text-ink">Occupancy</h2>
                <dl className="mt-4 space-y-2 text-sm">
                  <Row label="Total rooms" value={report.occupancy.total_rooms} />
                  <Row label="Available" value={report.occupancy.available_rooms} />
                  <Row label="Partially occupied" value={report.occupancy.partially_occupied_rooms} />
                  <Row label="Full" value={report.occupancy.full_rooms} />
                  <Row label="Reserved" value={report.occupancy.reserved_rooms} />
                  <Row label="Remaining slots" value={report.occupancy.remaining_slots} />
                </dl>
                <Link
                  to="/admin/rooms"
                  className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"
                >
                  Room management <ArrowRight size={14} />
                </Link>
              </Card>
            </FadeIn>

            <FadeIn delay={140}>
              <Card className="h-full border-brand-100">
                <h2 className="font-display text-lg font-semibold text-ink">Payments</h2>
                <dl className="mt-4 space-y-2 text-sm">
                  <Row label="Expected" value={formatCurrency(report.payments.total_expected)} />
                  <Row label="Collected" value={formatCurrency(report.payments.total_collected)} />
                  <Row
                    label="Outstanding"
                    value={formatCurrency(report.payments.outstanding_balance)}
                  />
                  <Row label="Paid clients" value={report.payments.paid_clients} />
                  <Row label="Unpaid clients" value={report.payments.unpaid_clients} />
                  <Row label="Overdue accounts" value={report.payments.overdue_accounts} />
                </dl>
                <Link
                  to="/admin/payments"
                  className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"
                >
                  Payment management <ArrowRight size={14} />
                </Link>
              </Card>
            </FadeIn>

            <FadeIn delay={180}>
              <Card className="h-full border-brand-100">
                <h2 className="font-display text-lg font-semibold text-ink">Reservations</h2>
                <dl className="mt-4 space-y-2 text-sm">
                  <Row label="Pending" value={report.reservations.pending} />
                  <Row label="Approved" value={report.reservations.approved} />
                  <Row label="Rejected" value={report.reservations.rejected} />
                  <Row label="Cancelled" value={report.reservations.cancelled} />
                  <Row label="Total" value={report.reservations.total} />
                </dl>
                <Link
                  to="/admin/reservations"
                  className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"
                >
                  Reservation management <ArrowRight size={14} />
                </Link>
              </Card>
            </FadeIn>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-50 pb-2 last:border-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold text-ink">{value}</dd>
    </div>
  );
}
