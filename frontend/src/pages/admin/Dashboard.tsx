import {
  BedDouble,
  CalendarCheck,
  ChevronRight,
  CircleCheckBig,
  CreditCard,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { PageHeader } from "../../components/PageHeader";
import { useAuth } from "../../context/AuthContext";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  getAdminDashboard,
  type AdminDashboardSummary,
} from "../../services/adminDashboardService";
import { CountUp } from "../../components/ui/CountUp";

function peso(amount: string | number): string {
  return `₱${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const KIND_ICONS: Record<string, LucideIcon> = {
  reservation: CalendarCheck,
  proof: CalendarCheck,
  rent_payment: Inbox,
  payment: CreditCard,
};

function StatCard({
  to,
  icon: Icon,
  tone,
  label,
  value,
  detail,
  children,
}: {
  to: string;
  icon: LucideIcon;
  tone: string;
  label: string;
  value: React.ReactNode;
  detail?: string;
  children?: React.ReactNode;
}) {
  return (
    <Link to={to} className="group block h-full rounded-3xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
      <Card className="relative h-full rounded-3xl border-slate-200/80 p-5 transition-all duration-300 group-hover:-translate-y-0.5 group-hover:border-brand-200 group-hover:shadow-md">
        <div className="flex items-center justify-between">
          <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${tone}`}>
            <Icon className="h-5 w-5" aria-hidden />
          </span>
          <ChevronRight className="h-5 w-5 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
        </div>
        <p className="mt-4 text-[0.95rem] text-slate-500">{label}</p>
        <p className="mt-0.5 font-display text-3xl font-bold tracking-tight text-ink">{value}</p>
        {children}
        {detail && <p className="mt-1.5 text-sm text-slate-500">{detail}</p>}
      </Card>
    </Link>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [error, setError] = useState(false);

  function load() {
    setError(false);
    getAdminDashboard()
      .then(setSummary)
      .catch(() => setError(true));
  }

  useEffect(load, []);
  // Figures stay current as payments, reservations and tenants change.
  useLiveRefresh(["payments", "reservations", "clients", "rooms"], load);

  const firstName = user?.name.split(" ")[0] ?? "";
  const collectedPct =
    summary && Number(summary.expected_this_month) > 0
      ? Math.min(100, Math.round((Number(summary.collected_this_month) / Number(summary.expected_this_month)) * 100))
      : 0;

  return (
    <div>
      <PageHeader
        icon={LayoutDashboard}
        title={`${greeting()}, ${firstName}`}
        description="Here's what needs your attention today."
      />

      {error && (
        <Card className="rounded-3xl">
          <p className="text-rose-600">Couldn't load the dashboard.</p>
          <Button className="mt-3" onClick={load}>Try again</Button>
        </Card>
      )}
      {!error && !summary && <LoadingSpinner label="Loading dashboard…" />}

      {summary && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <FadeIn>
              <StatCard
                to="/admin/reservations"
                icon={CalendarCheck}
                tone="bg-amber-50 text-amber-600"
                label="Reservations to review"
                value={<CountUp value={summary.pending_reservations} />}
                detail={
                  summary.awaiting_proof_review
                    ? `${summary.awaiting_proof_review} reservation fee${summary.awaiting_proof_review === 1 ? "" : "s"} to check`
                    : "No reservation fees to check"
                }
              />
            </FadeIn>
            <FadeIn delay={60}>
              <StatCard
                to="/admin/payments?tab=verify"
                icon={Inbox}
                tone="bg-violet-50 text-violet-600"
                label="Online payments to verify"
                value={<CountUp value={summary.rent_payments_to_verify} />}
                detail="GCash, Maya and bank receipts"
              />
            </FadeIn>
            <FadeIn delay={120}>
              <StatCard
                to="/admin/payments"
                icon={CreditCard}
                tone="bg-emerald-50 text-emerald-600"
                label="Rent collected this month"
                value={<CountUp value={Number(summary.collected_this_month)} format={peso} />}
                detail={`of ${peso(summary.expected_this_month)} · ${summary.overdue_accounts} overdue`}
              >
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-label={`${collectedPct}% collected`}>
                  <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-1000 ease-out" style={{ width: `${collectedPct}%` }} />
                </div>
              </StatCard>
            </FadeIn>
            <FadeIn delay={180}>
              <StatCard
                to="/admin/rooms"
                icon={BedDouble}
                tone="bg-sky-50 text-sky-600"
                label="Occupancy"
                value={<CountUp value={summary.occupancy_rate} format={(n) => `${Math.round(n)}%`} />}
                detail={`${summary.active_clients} tenant${summary.active_clients === 1 ? "" : "s"} · ${summary.available_rooms} empty room${summary.available_rooms === 1 ? "" : "s"}`}
              />
            </FadeIn>
          </div>

          <FadeIn delay={220} className="mt-6">
            <Card className="rounded-3xl border-slate-200/80 p-0">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
                <h2 className="font-display text-lg font-semibold text-ink">Needs attention</h2>
                {summary.unread_notifications > 0 && (
                  <Link to="/admin/notifications" className="text-sm font-semibold text-brand-700 hover:underline">
                    {summary.unread_notifications} unread notification{summary.unread_notifications === 1 ? "" : "s"}
                  </Link>
                )}
              </div>
              {summary.attention_items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
                  <CircleCheckBig className="h-10 w-10 text-emerald-500" />
                  <p className="font-display text-lg font-semibold text-ink">You're all caught up</p>
                  <p className="text-[0.95rem] text-slate-500">Nothing urgent right now.</p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {summary.attention_items.map((item, i) => {
                    const Icon = KIND_ICONS[item.kind] ?? CalendarCheck;
                    return (
                      <li key={`${item.kind}-${item.id}-${i}`}>
                        <Link to={item.href} className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-brand-50/40 sm:px-6">
                          <span className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 group-hover:bg-brand-100 group-hover:text-brand-700">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-ink">{item.title}</span>
                            {item.subtitle && <span className="block text-sm text-slate-500">{item.subtitle}</span>}
                          </span>
                          <ChevronRight className="h-5 w-5 flex-shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </FadeIn>
        </>
      )}
    </div>
  );
}
