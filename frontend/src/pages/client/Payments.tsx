import { AlertCircle, CheckCircle2, Clock3, CreditCard, Receipt, Send, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { PageHeader } from "../../components/PageHeader";
import { PaymentRecordList } from "../../components/payments/PaymentRecordList";
import { PayRentModal } from "../../components/payments/PayRentModal";
import { StatusBadge } from "../../components/StatusBadge";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  listMyPayments,
  listMyPaymentTransactions,
  type ClientPaymentRecord,
  type Payment,
  type PaymentStatus,
} from "../../services/clientDashboardService";
import { listMyRentSubmissions, type RentPaymentSubmission } from "../../services/rentPaymentService";
import { formatDateOnly } from "../../utils/money";

const DUE = new Set<PaymentStatus>(["unpaid", "partially_paid", "overdue"]);

function peso(amount: number | string): string {
  return `₱${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function period(month: number | null, year: number | null, style: "long" | "short" = "long"): string {
  if (!month || !year) return "Billing period";
  return new Date(year, month - 1, 1).toLocaleString("en-PH", { month: style, year: "numeric" });
}

function dateLabel(iso: string | null): string {
  return formatDateOnly(iso);
}

type Tab = "due" | "history";

export function Payments() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "history" ? "history" : "due";
  const [bills, setBills] = useState<Payment[] | null>(null);
  const [submissions, setSubmissions] = useState<RentPaymentSubmission[]>([]);
  const [records, setRecords] = useState<ClientPaymentRecord[]>([]);
  const [error, setError] = useState(false);
  const [paying, setPaying] = useState<Payment | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [filter, setFilter] = useState<"all" | PaymentStatus>("all");

  const load = useCallback(() => {
    Promise.all([listMyPayments(), listMyRentSubmissions(), listMyPaymentTransactions()])
      .then(([billList, submissionList, recordList]) => {
        setBills(billList);
        setSubmissions(submissionList);
        setRecords(recordList);
        setError(false);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // A payment verified, recorded or corrected by the admin shows up live.
  useLiveRefresh(["payments"], load);

  const due = useMemo(() => (bills ?? []).filter((b) => DUE.has(b.status)), [bills]);
  const totalDue = due.reduce((sum, b) => sum + b.remaining, 0);
  const totalPending = due.reduce((sum, b) => sum + b.pending_amount, 0);
  const nextDue = due
    .map((b) => b.due_date)
    .filter(Boolean)
    .sort()[0] as string | undefined;
  const latestByBill = useMemo(() => {
    const map = new Map<number, RentPaymentSubmission>();
    for (const s of submissions) if (!map.has(s.billing_record_id)) map.set(s.billing_record_id, s);
    return map;
  }, [submissions]);
  const history = useMemo(
    () => (bills ?? []).filter((b) => filter === "all" || b.status === filter),
    [bills, filter],
  );

  if (error) {
    return <EmptyState title="Couldn't load your payments" description="Check your connection and try again." action={<Button onClick={load}>Try again</Button>} />;
  }
  if (!bills) return <LoadingSpinner label="Loading your payments…" />;

  return (
    <div>
      <PageHeader icon={CreditCard} title="Payments" description="Pay your rent online and keep track of every bill." />

      {/* Summary */}
      <section className="mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 to-brand-900 p-6 text-white shadow-lg shadow-brand-900/15 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-white/75">{totalDue > 0 ? "Amount due" : "You're all paid up"}</p>
            <p className="mt-1 font-display text-4xl font-bold tracking-tight">{peso(totalDue)}</p>
            <p className="mt-2 text-[0.95rem] text-white/80">
              {totalDue > 0 && nextDue ? `Next due date: ${dateLabel(nextDue)}` : "Thank you for paying on time."}
              {totalPending > 0 && ` · ${peso(totalPending)} waiting for verification`}
            </p>
          </div>
          {due.length > 0 && (
            <Button
              className="bg-white! text-brand-800! hover:bg-brand-50! px-6 py-3 text-base"
              onClick={() => setPaying(due.find((b) => b.remaining - b.pending_amount > 0) ?? due[0])}
              disabled={due.every((b) => b.remaining - b.pending_amount <= 0)}
            >
              <Send size={18} /> Pay online
            </Button>
          )}
        </div>
      </section>

      {justSent && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-[0.95rem] text-emerald-800 ring-1 ring-emerald-200" role="status">
          <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0" />
          <p>Payment sent! The admin will check your receipt and you'll get a notification once it's verified.</p>
        </div>
      )}

      <div className="mb-4 flex gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200 sm:w-fit" role="tablist">
        {([
          ["due", `To pay${due.length ? ` (${due.length})` : ""}`],
          ["history", "History"],
        ] as [Tab, string][]).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setParams(id === "due" ? {} : { tab: id }, { replace: true })}
            className={`flex-1 rounded-xl px-5 py-2 text-[0.95rem] font-semibold transition sm:flex-none ${tab === id ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "due" &&
        (due.length === 0 ? (
          <EmptyState title="Nothing to pay right now" description="New bills appear here on your billing day. You'll also get a reminder a few days before it's due." />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {due.map((bill) => {
              const latest = latestByBill.get(bill.id);
              const canPay = bill.remaining - bill.pending_amount > 0;
              const paidPct = bill.amount > 0 ? Math.min(100, (bill.amount_paid / bill.amount) * 100) : 0;
              return (
                <article key={bill.id} className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-ink">{period(bill.billing_month, bill.billing_year)} rent</h2>
                      <p className={`mt-0.5 text-sm ${bill.status === "overdue" ? "font-semibold text-rose-700" : "text-slate-500"}`}>
                        {bill.status === "overdue" ? "Overdue since " : "Due "}
                        {dateLabel(bill.due_date)}
                      </p>
                    </div>
                    <StatusBadge status={bill.status} />
                  </div>

                  <p className="mt-4 font-display text-3xl font-bold text-ink">{peso(bill.remaining)}</p>
                  <p className="text-sm text-slate-500">
                    left of {peso(bill.amount)}
                    {bill.amount_paid > 0 && ` · ${peso(bill.amount_paid)} paid`}
                  </p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                    <div className="h-full rounded-full bg-brand-500" style={{ width: `${paidPct}%` }} />
                  </div>

                  {bill.pending_amount > 0 && (
                    <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
                      <Clock3 className="mt-0.5 h-4 w-4 flex-shrink-0" />
                      {peso(bill.pending_amount)} sent — waiting for the admin to verify.
                    </p>
                  )}
                  {latest?.status === "rejected" && bill.pending_amount === 0 && (
                    <p className="mt-4 flex items-start gap-2 rounded-2xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                      <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                      <span>
                        Your last payment ({peso(latest.amount)}) couldn't be verified: {latest.rejection_reason}. Please send it again.
                      </span>
                    </p>
                  )}

                  <div className="mt-5">
                    <Button onClick={() => setPaying(bill)} disabled={!canPay} className="w-full sm:w-auto">
                      <Send size={16} /> {latest?.status === "rejected" && bill.pending_amount === 0 ? "Send again" : "Pay online"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ))}

      {tab === "history" && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 font-display text-lg font-semibold text-ink">Payments received</h2>
            <PaymentRecordList
              records={records}
              emptyText="No payments recorded yet. Payments appear here once the admin records or verifies them."
            />
          </section>

          <div>
          <h2 className="mb-3 font-display text-lg font-semibold text-ink">Bills</h2>
          <div className="flex flex-wrap gap-2">
            {([
              ["all", "All"],
              ["paid", "Fully paid"],
              ["partially_paid", "Partially paid"],
              ["unpaid", "Unpaid"],
              ["overdue", "Overdue"],
            ] as ["all" | PaymentStatus, string][]).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${filter === id ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-brand-50"}`}
              >
                {label}
              </button>
            ))}
          </div>
          </div>

          {history.length === 0 ? (
            <EmptyState title="No bills here" description="Try a different filter." />
          ) : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
              {history.map((bill) => (
                <li key={bill.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                      <Receipt className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-semibold text-ink">{period(bill.billing_month, bill.billing_year)}</p>
                      <p className="text-sm text-slate-500">
                        Due {dateLabel(bill.due_date)}
                        {bill.paid_at && ` · Last paid ${dateLabel(bill.paid_at)}`}
                        {bill.method && ` · ${bill.method}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 sm:justify-end">
                    <p className="text-right">
                      <span className="block font-semibold text-ink">{peso(bill.amount_paid)}</span>
                      <span className="block text-sm text-slate-500">of {peso(bill.amount)}</span>
                    </p>
                    <StatusBadge status={bill.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {submissions.length > 0 && (
            <section>
              <h2 className="mb-3 font-display text-lg font-semibold text-ink">Online payments you sent</h2>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
                {submissions.map((s) => (
                  <li key={s.id} className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-ink">
                        {peso(s.amount)} via {s.method}
                        <span className="font-normal text-slate-500"> · {period(s.billing_month, s.billing_year, "short")}</span>
                      </p>
                      <p className="text-sm text-slate-500">
                        Sent {dateLabel(s.created_at)} · Ref {s.reference_number}
                        {s.status === "rejected" && s.rejection_reason && <span className="text-rose-600"> · {s.rejection_reason}</span>}
                      </p>
                    </div>
                    <StatusBadge status={s.status === "submitted" ? "pending" : s.status} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {due.length > 0 && tab === "due" && (
        <p className="mt-6 flex items-start gap-2 text-sm text-slate-500">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          Paying in cash? Hand it to the admin — they'll record it and it will show here.
        </p>
      )}

      <PayRentModal
        open={paying !== null}
        bill={paying}
        onClose={() => setPaying(null)}
        onSubmitted={() => {
          setJustSent(true);
          load();
        }}
      />
    </div>
  );
}
