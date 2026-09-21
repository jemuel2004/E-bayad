import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  Receipt,
  UserCircle,
} from "lucide-react";
import { Card } from "../../components/Card";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { RoomPhoto } from "../../components/rooms/RoomPhoto";
import { StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import {
  getDashboardSummary,
  type ClientDashboardSummary,
} from "../../services/clientDashboardService";

function formatCurrency(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

const quickLinks = [
  { to: "/client/room", label: "My Room", icon: DoorOpen, hint: "View your space" },
  { to: "/client/payments", label: "My Payments", icon: CreditCard, hint: "What's due" },
  {
    to: "/client/reservation-status",
    label: "Reservations",
    icon: CalendarCheck,
    hint: "Track requests",
  },
  { to: "/client/profile", label: "Profile", icon: UserCircle, hint: "Your details" },
] as const;

export function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<ClientDashboardSummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getDashboardSummary()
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
          Your room, rent, and reservation updates in one place.
        </p>
      </FadeIn>

      {error && (
        <FadeIn className="mt-6">
          <Card>
            <p className="text-sm text-red-600">Unable to load your account summary.</p>
            <button
              type="button"
              className="mt-3 text-sm font-semibold text-brand-700 hover:underline"
              onClick={() => {
                setError(false);
                setSummary(null);
                getDashboardSummary()
                  .then(setSummary)
                  .catch(() => setError(true));
              }}
            >
              Try again
            </button>
          </Card>
        </FadeIn>
      )}

      {!error && !summary && (
        <div className="mt-8">
          <LoadingSpinner label="Loading your account..." />
        </div>
      )}

      {!error && summary && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Reservation Status",
                value: summary.reservation_status ? (
                  <StatusBadge status={summary.reservation_status} />
                ) : (
                  <span className="text-sm text-slate-400">No reservation yet</span>
                ),
                to: "/client/reservation-status",
                accent: "text-brand-700",
              },
              {
                label: "Monthly Rent",
                value:
                  summary.monthly_rent != null ? formatCurrency(summary.monthly_rent) : "—",
                to: "/client/room",
                accent: "text-ink",
              },
              {
                label: "Remaining Balance",
                value: formatCurrency(summary.remaining_balance),
                to: "/client/payments",
                accent: summary.remaining_balance > 0 ? "text-rose-700" : "text-brand-700",
              },
              {
                label: "Next Payment Due",
                value: summary.next_payment_due_date
                  ? new Date(summary.next_payment_due_date).toLocaleDateString()
                  : "—",
                to: "/client/payments",
                accent: "text-amber-700",
              },
            ].map((stat, index) => (
              <FadeIn key={stat.label} delay={index * 60}>
                <Link to={stat.to} className="block h-full">
                  <Card className="h-full border-brand-100 transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-md">
                    <p className="text-sm text-slate-500">{stat.label}</p>
                    <div className={`mt-2 font-display text-2xl font-bold ${stat.accent}`}>
                      {stat.value}
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                      View <ArrowRight size={12} />
                    </span>
                  </Card>
                </Link>
              </FadeIn>
            ))}
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <FadeIn delay={100} className="lg:col-span-2">
              <Card className="border-brand-100">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold text-ink">Billing overview</h2>
                  <Link
                    to="/client/payment-history"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                  >
                    <Receipt size={14} /> History
                  </Link>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Total billed
                    </p>
                    <p className="mt-1 font-display text-xl font-bold text-ink">
                      {formatCurrency(summary.total_due)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-brand-50 px-4 py-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-brand-700">
                      Amount paid
                    </p>
                    <p className="mt-1 font-display text-xl font-bold text-brand-800">
                      {formatCurrency(summary.total_paid)}
                    </p>
                  </div>
                </div>
                {summary.remaining_balance > 0 ? (
                  <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    You still have {formatCurrency(summary.remaining_balance)} outstanding. Visit{" "}
                    <Link to="/client/payments" className="font-semibold underline">
                      My Payments
                    </Link>{" "}
                    for details — settle with the admin / boarding house office.
                  </p>
                ) : (
                  <p className="mt-4 text-sm text-slate-500">You&apos;re all caught up on rent.</p>
                )}
              </Card>
            </FadeIn>

            <FadeIn delay={140}>
              <Card className="flex h-full flex-col border-brand-100">
                <h2 className="font-display text-lg font-semibold text-ink">Your room</h2>
                {summary.assigned_room ? (
                  <>
                    <div className="mt-3 overflow-hidden rounded-xl">
                      <RoomPhoto
                        room={summary.assigned_room}
                        className="aspect-[4/3] w-full"
                        showLabel
                      />
                    </div>
                    <p className="mt-3 font-medium text-ink">
                      Room {summary.assigned_room.room_number}
                    </p>
                    <p className="text-sm text-slate-500">{summary.assigned_room.type}</p>
                    <Link
                      to="/client/room"
                      className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-brand-700 hover:underline"
                    >
                      Open room details <ArrowRight size={14} />
                    </Link>
                  </>
                ) : (
                  <div className="mt-4 flex flex-1 flex-col justify-center">
                    <p className="text-sm text-slate-500">
                      No room assigned yet. Once your reservation is approved, it will show here.
                    </p>
                    <Link
                      to="/client/reservation-status"
                      className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline"
                    >
                      Check reservation <ArrowRight size={14} />
                    </Link>
                  </div>
                )}
              </Card>
            </FadeIn>
          </div>

          {summary.unread_notifications > 0 && (
            <FadeIn delay={180} className="mt-6">
              <Link to="/client/notifications">
                <Card className="flex items-center gap-3 border-brand-200 bg-brand-50/60 transition-colors hover:bg-brand-50">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-700 shadow-sm">
                    <Bell size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">
                      {summary.unread_notifications} unread notification
                      {summary.unread_notifications === 1 ? "" : "s"}
                    </p>
                    <p className="text-sm text-slate-500">Tap to review reservation and payment updates.</p>
                  </div>
                  <ArrowRight size={16} className="text-brand-700" />
                </Card>
              </Link>
            </FadeIn>
          )}

          <FadeIn delay={200} className="mt-6">
            <h2 className="mb-3 font-display text-lg font-semibold text-ink">Quick links</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {quickLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
                    <link.icon size={18} />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{link.label}</span>
                    <span className="text-xs text-slate-500">{link.hint}</span>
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
