import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  Users,
} from "lucide-react";
import { Card } from "../../components/Card";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { useAuth } from "../../context/AuthContext";
import {
  getAdminDashboard,
  type AdminDashboardSummary,
} from "../../services/adminDashboardService";

function formatCurrency(amount: string | number): string {
  const n = typeof amount === "string" ? Number(amount) : amount;
  return `₱${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const quickLinks = [
  { to: "/admin/reservations", label: "Reservations", icon: CalendarCheck, hint: "Review & approve" },
  { to: "/admin/clients", label: "Clients", icon: Users, hint: "Manage tenants" },
  { to: "/admin/rooms", label: "Rooms", icon: DoorOpen, hint: "Occupancy & listings" },
  { to: "/admin/payments", label: "Payments", icon: CreditCard, hint: "Collect rent" },
] as const;

export function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getAdminDashboard()
      .then(setSummary)
      .catch(() => setError(true));
  }, []);

  return (
    <div>
      <FadeIn>
        <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">
          Welcome, {user?.name}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Here&apos;s what needs attention across E-Bayad right now.
        </p>
      </FadeIn>

      {error && (
        <FadeIn className="mt-6">
          <Card>
            <p className="text-sm text-red-600">Unable to load dashboard summary. Try refreshing.</p>
          </Card>
        </FadeIn>
      )}

      {!error && !summary && (
        <div className="mt-8">
          <LoadingSpinner label="Loading dashboard..." />
        </div>
      )}

      {!error && summary && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Pending Reservations",
                value: String(summary.pending_reservations),
                to: "/admin/reservations",
                accent: "text-amber-700",
              },
              {
                label: "Active Clients",
                value: String(summary.active_clients),
                to: "/admin/clients",
                accent: "text-brand-700",
              },
              {
                label: "Outstanding Payments",
                value: formatCurrency(summary.outstanding_balance),
                to: "/admin/payments",
                accent: "text-rose-700",
              },
              {
                label: "Available Rooms",
                value: String(summary.available_rooms),
                to: "/admin/rooms",
                accent: "text-sky-700",
              },
            ].map((stat, index) => (
              <FadeIn key={stat.label} delay={index * 70}>
                <Link to={stat.to} className="block h-full">
                  <Card className="h-full border-brand-100 transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-md">
                    <p className="text-sm text-slate-500">{stat.label}</p>
                    <p className={`mt-2 font-display text-2xl font-bold ${stat.accent}`}>
                      {stat.value}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                      View <ArrowRight size={12} />
                    </span>
                  </Card>
                </Link>
              </FadeIn>
            ))}
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <FadeIn delay={120} className="lg:col-span-2">
              <Card className="border-brand-100">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold text-ink">Needs attention</h2>
                  {summary.unread_notifications > 0 && (
                    <Link
                      to="/admin/notifications"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800 transition-colors hover:bg-brand-100"
                    >
                      <Bell size={14} />
                      {summary.unread_notifications} unread
                    </Link>
                  )}
                </div>

                {summary.attention_items.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    You&apos;re all caught up — nothing urgent right now.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {summary.attention_items.map((item, i) => (
                      <li key={`${item.kind}-${item.id}-${i}`}>
                        <Link
                          to={item.href}
                          className="group flex items-start justify-between gap-3 py-3 transition-colors hover:bg-brand-50/50"
                        >
                          <div>
                            <p className="text-sm font-medium text-ink group-hover:text-brand-800">
                              {item.title}
                            </p>
                            {item.subtitle && (
                              <p className="mt-0.5 text-xs text-slate-500">{item.subtitle}</p>
                            )}
                          </div>
                          <ArrowRight
                            size={16}
                            className="mt-0.5 flex-shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </FadeIn>

            <FadeIn delay={180}>
              <Card className="border-brand-100">
                <h2 className="mb-4 font-display text-lg font-semibold text-ink">This month</h2>
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Expected</dt>
                    <dd className="font-semibold text-ink">
                      {formatCurrency(summary.expected_this_month)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Collected</dt>
                    <dd className="font-semibold text-brand-700">
                      {formatCurrency(summary.collected_this_month)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Overdue accounts</dt>
                    <dd className="font-semibold text-rose-700">{summary.overdue_accounts}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Occupancy</dt>
                    <dd className="font-semibold text-ink">{summary.occupancy_rate}%</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Proofs to review</dt>
                    <dd className="font-semibold text-amber-700">
                      {summary.awaiting_proof_review}
                    </dd>
                  </div>
                </dl>
                <Link
                  to="/admin/reports"
                  className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
                >
                  Open reports <ArrowRight size={14} />
                </Link>
              </Card>
            </FadeIn>
          </div>

          <FadeIn delay={220} className="mt-6">
            <h2 className="mb-3 font-display text-lg font-semibold text-ink">Quick actions</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {quickLinks.map(({ to, label, icon: Icon, hint }) => (
                <Link
                  key={to}
                  to={to}
                  className="group flex items-center gap-3 rounded-xl border border-brand-100 bg-white p-4 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
                    <Icon size={20} strokeWidth={1.75} />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{label}</span>
                    <span className="text-xs text-slate-500">{hint}</span>
                  </span>
                </Link>
              ))}
            </div>
          </FadeIn>
        </>
      )}
    </div>
  );
}
