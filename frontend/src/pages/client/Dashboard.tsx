import { AlertTriangle, CalendarCheck, CalendarClock, CheckCircle2, ChevronRight, DoorOpen, MessageCircle, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { PaymentRecordList } from "../../components/payments/PaymentRecordList";
import { RoomPhoto } from "../../components/rooms/RoomPhoto";
import { StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { listContacts, openDirect } from "../../services/chatService";
import { getDashboardSummary, type ClientDashboardSummary } from "../../services/clientDashboardService";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";

function peso(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

/** "2026-12-01" as a local date (new Date("2026-12-01") would be UTC midnight). */
function parseDateOnly(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function daysFromToday(value: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDateOnly(value).getTime() - today.getTime()) / 86_400_000);
}

const STATUS_TEXT: Record<ClientDashboardSummary["payment_status"], string> = {
  paid: "Fully Paid",
  partially_paid: "Partially Paid",
  unpaid: "Unpaid",
  none: "No bills yet",
};

const STATUS_TONE: Record<ClientDashboardSummary["payment_status"], string> = {
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  partially_paid: "bg-sky-50 text-sky-700 ring-sky-200",
  unpaid: "bg-amber-50 text-amber-800 ring-amber-200",
  none: "bg-slate-100 text-slate-600 ring-slate-200",
};

/**
 * Spec: total room payment, total paid, remaining balance, status, the
 * next payment date the admin set (or a "not scheduled yet" message) and
 * the latest recorded payments. View only - the tenant can't edit any of it.
 */
function PaymentInfo({ summary }: { summary: ClientDashboardSummary }) {
  const next = summary.next_payment_date;
  const days = next ? daysFromToday(next) : null;
  const when =
    days === null ? null : days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 1 ? `In ${days} days` : `${-days} day${days === -1 ? "" : "s"} ago`;

  return (
    <Card className="rounded-3xl border-slate-200/80 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-ink">My payments</h2>
        <Link to="/client/payments?tab=history" className="text-[0.95rem] font-semibold text-brand-700 hover:underline">
          Full payment history
        </Link>
      </div>

      {summary.has_overdue && (
        <p className="mt-4 flex items-start gap-2.5 rounded-2xl bg-rose-50 px-4 py-3 text-[0.95rem] text-rose-800 ring-1 ring-rose-200" role="alert">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0" />
          You have an overdue bill. Please pay as soon as you can, or message the admin if you need more time.
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 overflow-hidden rounded-2xl bg-slate-50/70 ring-1 ring-slate-200 lg:grid-cols-4 [&>div]:border-slate-200 [&>div:nth-child(odd)]:border-r lg:[&>div]:border-r lg:[&>div:last-child]:border-r-0 [&>div:nth-child(-n+2)]:border-b lg:[&>div:nth-child(-n+2)]:border-b-0">
        <div className="px-4 py-3">
          <dt className="text-sm text-slate-500">Total room payment</dt>
          <dd className="mt-1 font-display text-xl font-bold text-ink">{peso(summary.total_due)}</dd>
        </div>
        <div className="px-4 py-3">
          <dt className="text-sm text-slate-500">Total paid</dt>
          <dd className="mt-1 font-display text-xl font-bold text-ink">{peso(summary.total_paid)}</dd>
        </div>
        <div className="px-4 py-3">
          <dt className="text-sm text-slate-500">Remaining balance</dt>
          <dd className={`mt-1 font-display text-xl font-bold ${summary.remaining_balance > 0 ? "text-brand-700" : "text-ink"}`}>
            {peso(summary.remaining_balance)}
          </dd>
        </div>
        <div className="px-4 py-3">
          <dt className="text-sm text-slate-500">Status</dt>
          <dd className="mt-1.5">
            <span className={`inline-flex rounded-full px-2.5 py-1 text-sm font-semibold ring-1 ${STATUS_TONE[summary.payment_status]}`}>
              {STATUS_TEXT[summary.payment_status]}
            </span>
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-slate-200 px-4 py-3.5">
        <span className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <CalendarClock className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <p className="text-sm text-slate-500">Next payment date</p>
          {next ? (
            <p className="font-semibold text-ink">
              {parseDateOnly(next).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
              <span className="ml-2 text-sm font-medium text-slate-500">({when})</span>
            </p>
          ) : (
            <p className="text-[0.95rem] text-slate-600">
              Not scheduled yet. The admin will set it, and you'll get a notification when they do.
            </p>
          )}
        </div>
      </div>

      <h3 className="mb-2 mt-5 text-[0.95rem] font-semibold text-slate-700">Recent payments</h3>
      <PaymentRecordList records={summary.recent_payments} emptyText="No payments recorded yet." />
    </Card>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { unreadTotal } = useChat();
  const [summary, setSummary] = useState<ClientDashboardSummary | null>(null);
  const [error, setError] = useState(false);
  const [opening, setOpening] = useState(false);

  function load() {
    setError(false);
    getDashboardSummary()
      .then(setSummary)
      .catch(() => setError(true));
  }
  useEffect(load, []);
  // The admin approved a payment, corrected an amount or set the next
  // payment date: the figures below update without a page refresh.
  useLiveRefresh(["payments", "clients", "rooms"], load);

  async function messageAdmin() {
    setOpening(true);
    try {
      const admin = (await listContacts()).find((c) => c.role === "admin");
      if (!admin) {
        navigate("/client/messages");
        return;
      }
      const conversation = await openDirect(admin.id);
      navigate(`/client/messages/${conversation.id}`);
    } catch {
      navigate("/client/messages");
    } finally {
      setOpening(false);
    }
  }

  const firstName = user?.name.split(" ")[0] ?? "";
  const dueDate = summary?.next_payment_due_date ? parseDateOnly(summary.next_payment_due_date) : null;
  const overdue = summary?.has_overdue ?? false;

  return (
    <div>
      <FadeIn>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Hi, {firstName} 👋</h1>
        <p className="mt-1 text-[0.95rem] text-slate-500">Your rent, room and messages in one place.</p>
      </FadeIn>

      {error && (
        <Card className="mt-6 rounded-3xl">
          <p className="text-rose-600">Couldn't load your account summary.</p>
          <Button className="mt-3" onClick={load}>Try again</Button>
        </Card>
      )}
      {!error && !summary && <div className="mt-8"><LoadingSpinner label="Loading your account…" /></div>}

      {summary && (
        <div className="mt-6 grid gap-5 lg:grid-cols-3">
          <FadeIn className="lg:col-span-2">
            <section
              className={`h-full rounded-3xl p-6 shadow-lg sm:p-7 ${
                summary.remaining_balance > 0
                  ? overdue
                    ? "bg-gradient-to-br from-rose-600 to-rose-800 text-white shadow-rose-900/15"
                    : "bg-gradient-to-br from-brand-700 to-brand-900 text-white shadow-brand-900/15"
                  : "bg-white text-ink shadow-slate-900/5 ring-1 ring-slate-200"
              }`}
            >
              {summary.remaining_balance > 0 ? (
                <div className="flex h-full flex-col justify-between gap-6">
                  <div>
                    <p className="text-[0.95rem] font-medium text-white/80">{overdue ? "Overdue rent" : "Amount due"}</p>
                    <p className="mt-1 font-display text-4xl font-bold tracking-tight sm:text-5xl">{peso(summary.remaining_balance)}</p>
                    {dueDate && (
                      <p className="mt-2 text-[0.95rem] text-white/85">
                        {overdue ? "Was due" : "Due"} {dueDate.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" })}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/client/payments">
                      <Button className="bg-white! px-6 py-3 text-base text-brand-800! hover:bg-brand-50!">
                        <Send size={18} /> Pay online
                      </Button>
                    </Link>
                    <Link to="/client/payments?tab=history">
                      <Button variant="secondary" className="border-white/30! bg-white/10! px-5 py-3 text-base text-white! hover:bg-white/20!">
                        Payment history
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col justify-center gap-3">
                  <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                  <p className="font-display text-2xl font-bold">You're all paid up</p>
                  <p className="text-[0.95rem] text-slate-500">
                    Thank you! Your next bill appears on your billing day, and we'll remind you before it's due.
                  </p>
                  <Link to="/client/payments?tab=history" className="text-sm font-semibold text-brand-700 hover:underline">
                    See payment history
                  </Link>
                </div>
              )}
            </section>
          </FadeIn>

          <FadeIn delay={80}>
            {summary.assigned_room ? (
              <Link to="/client/room" className="group block h-full">
                <Card className="flex h-full flex-col rounded-3xl border-slate-200/80 p-0 transition-all group-hover:-translate-y-0.5 group-hover:shadow-md">
                  <div className="overflow-hidden rounded-t-3xl">
                    <RoomPhoto room={summary.assigned_room} className="aspect-[16/9] w-full" />
                  </div>
                  <div className="flex flex-1 items-center justify-between gap-3 p-5">
                    <div>
                      <p className="flex items-center gap-2 text-sm text-slate-500">
                        <DoorOpen className="h-4 w-4" /> My room
                      </p>
                      <p className="font-display text-xl font-bold text-ink">Room {summary.assigned_room.room_number}</p>
                      <p className="text-sm text-slate-500">
                        {summary.assigned_room.type}
                        {summary.monthly_rent != null && ` · ${peso(summary.monthly_rent)}/month`}
                      </p>
                    </div>
                    <ChevronRight className="h-5 w-5 text-slate-300 group-hover:text-brand-600" />
                  </div>
                </Card>
              </Link>
            ) : (
              <Link to="/client/reservation-status" className="group block h-full">
                <Card className="flex h-full flex-col justify-center gap-3 rounded-3xl border-slate-200/80 p-6 transition-all group-hover:shadow-md">
                  <CalendarCheck className="h-8 w-8 text-brand-600" />
                  <p className="font-display text-lg font-semibold text-ink">No room assigned yet</p>
                  {summary.reservation_status && <StatusBadge status={summary.reservation_status} />}
                  <p className="text-sm text-slate-500">Your room will show here once your reservation is approved.</p>
                </Card>
              </Link>
            )}
          </FadeIn>

          <FadeIn delay={110} className="lg:col-span-3">
            <PaymentInfo summary={summary} />
          </FadeIn>

          <FadeIn delay={140} className="lg:col-span-3">
            <Card className="flex flex-col gap-4 rounded-3xl border-slate-200/80 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="flex items-center gap-4">
                <span className="relative inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                  <MessageCircle className="h-6 w-6" />
                  {unreadTotal > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-xs font-bold text-white">
                      {unreadTotal > 9 ? "9+" : unreadTotal}
                    </span>
                  )}
                </span>
                <div>
                  <p className="font-display text-lg font-semibold text-ink">
                    {unreadTotal > 0 ? `${unreadTotal} new message${unreadTotal === 1 ? "" : "s"}` : "Messages"}
                  </p>
                  <p className="text-[0.95rem] text-slate-500">Chat with the admin and your housemates, or start a call.</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => navigate("/client/messages")}>Open messages</Button>
                <Button onClick={() => void messageAdmin()} disabled={opening}>
                  {opening ? "Opening…" : "Message the admin"}
                </Button>
              </div>
            </Card>
          </FadeIn>
        </div>
      )}
    </div>
  );
}
