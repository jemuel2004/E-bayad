import { CalendarPlus, CreditCard, Inbox, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { PageHeader } from "../../components/PageHeader";
import { Pagination } from "../../components/Pagination";
import { OnlinePaymentsPanel } from "../../components/payments/RentPaymentReview";
import { ClientPaymentDetailModal } from "../../components/payments/ClientPaymentDetailModal";
import { RecordPaymentModal } from "../../components/payments/RecordPaymentModal";
import { StatusBadge } from "../../components/StatusBadge";
import { ActionButton, RowActions } from "../../components/ui/RowActions";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { formatDateOnly } from "../../utils/money";
import {
  generateBilling,
  getPaymentSummary,
  listPaymentAccounts,
  type BillingStatus,
  type PaymentAccount,
  type PaymentSummary,
} from "../../services/paymentService";
import { countPendingRentPayments, notifyRentPaymentsChanged } from "../../services/rentPaymentService";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { useRowEffects } from "../../hooks/useRowEffects";
import { useToast } from "../../context/ToastContext";
import { TableSkeleton } from "../../components/ui/TableSkeleton";

const PAGE_SIZE = 10;

const STATUS_FILTERS: { label: string; value: BillingStatus | "all" }[] = [
  { label: "All", value: "all" },
  { label: "Fully Paid", value: "paid" },
  { label: "Partially Paid", value: "partially_paid" },
  { label: "Unpaid", value: "unpaid" },
  { label: "Overdue", value: "overdue" },
];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatCurrency(value: string): string {
  return `₱${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

const today = new Date();

export function PaymentManagement() {
  const [accounts, setAccounts] = useState<PaymentAccount[] | null>(null);
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [error, setError] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [statusFilter, setStatusFilter] = useState<BillingStatus | "all">("all");
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [search, setSearch] = useState("");

  const [detailClientId, setDetailClientId] = useState<number | null>(null);
  const [quickPayTarget, setQuickPayTarget] = useState<PaymentAccount | null>(null);

  const rows = useRowEffects<number>();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "verify" ? "verify" : "accounts";
  const [pendingCount, setPendingCount] = useState(0);
  const [confirmGenerate, setConfirmGenerate] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generateMessage, setGenerateMessage] = useState<string | null>(null);

  function refreshPending() {
    countPendingRentPayments()
      .then(setPendingCount)
      .catch(() => undefined);
  }

  useEffect(() => {
    refreshPending();
  }, []);

  const isCurrentMonth = month === today.getMonth() + 1 && year === today.getFullYear();

  function load() {
    setError(false);
    Promise.all([
      listPaymentAccounts({
        page,
        page_size: PAGE_SIZE,
        month,
        year,
        status: statusFilter === "all" ? undefined : statusFilter,
        search: search || undefined,
      }),
      getPaymentSummary(month, year),
    ])
      .then(([accountsResult, summaryResult]) => {
        setAccounts(accountsResult.items);
        setTotalPages(accountsResult.total_pages || 1);
        setSummary(summaryResult);
      })
      .catch(() => setError(true));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, month, year, statusFilter]);

  // Payments approved, recorded or corrected anywhere (another admin, an
  // approved reservation, the tenant's online payment) update this page.
  useLiveRefresh(["payments", "clients"], () => {
    load();
    refreshPending();
  });

  // Search is client-driven typing - debounce-free but reset to page 1 and
  // refetch only on submit, not on every keystroke, avoiding redundant calls.
  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    load();
  }

  function resetToCurrentMonth() {
    setMonth(today.getMonth() + 1);
    setYear(today.getFullYear());
    setPage(1);
  }

  const expected = summary ? Number(summary.total_expected_collection) : 0;
  const collected = summary ? Number(summary.total_collected_this_month) : 0;
  const collectionRate = expected > 0 ? Math.round((collected / expected) * 100) : 0;
  const noBillsThisPeriod =
    !isCurrentMonth && accounts !== null && accounts.length > 0 && accounts.every((a) => a.billing_record_id === null);
  const periodLabel = `${MONTH_NAMES[month - 1]} ${year}`;

  async function handleGenerate() {
    setGenerating(true);
    setGenerateMessage(null);
    try {
      const result = await generateBilling(month, year);
      setGenerateMessage(
        result.created
          ? `Created ${result.created} bill${result.created === 1 ? "" : "s"} for ${periodLabel}. Tenants were notified.`
          : `Every active tenant already has a bill for ${periodLabel}.`,
      );
      load();
    } catch (err) {
      setGenerateMessage(getApiErrorMessage(err, "Couldn't create the bills."));
    } finally {
      setGenerating(false);
      setConfirmGenerate(false);
    }
  }

  return (
    <FadeIn>
    <div>
      <PageHeader
        icon={CreditCard}
        title="Payments"
        description="Monthly rent for every tenant, and the online payments waiting for your check."
      />

      <div className="mb-5 flex gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200 sm:w-fit" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "accounts"}
          onClick={() => setParams({}, { replace: true })}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2 text-[0.95rem] font-semibold transition sm:flex-none ${tab === "accounts" ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
        >
          <Wallet className="h-4 w-4" /> Rent accounts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "verify"}
          onClick={() => setParams({ tab: "verify" }, { replace: true })}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2 text-[0.95rem] font-semibold transition sm:flex-none ${tab === "verify" ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
        >
          <Inbox className="h-4 w-4" /> Online payments
          {pendingCount > 0 && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${tab === "verify" ? "bg-white text-brand-800" : "bg-rose-600 text-white"}`}>
              {pendingCount}
            </span>
          )}
        </button>
      </div>

      {tab === "verify" ? (
        <OnlinePaymentsPanel
          onChanged={() => {
            refreshPending();
            notifyRentPaymentsChanged();
            load();
          }}
        />
      ) : (
      <>
      {summary && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Card className="p-5">
            <p className="text-sm text-slate-500">Collected · {periodLabel}</p>
            <p className="mt-1 font-display text-2xl font-bold text-emerald-700">
              {formatCurrency(summary.total_collected_this_month)}
              <span className="text-sm font-semibold text-slate-400"> of {formatCurrency(summary.total_expected_collection)}</span>
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-700 ease-out" style={{ width: `${Math.min(collectionRate, 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{collectionRate}% collected · {summary.paid_clients} paid</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-slate-500">Outstanding</p>
            <p className="mt-1 font-display text-2xl font-bold text-amber-700">
              {formatCurrency(summary.outstanding_balance)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{summary.unpaid_clients} haven&apos;t paid yet</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-slate-500">Overdue accounts</p>
            <p className={`mt-1 font-display text-2xl font-bold ${summary.overdue_accounts ? "text-rose-700" : "text-ink"}`}>
              {summary.overdue_accounts}
            </p>
            <p className="mt-1 text-xs text-slate-500">Reminders go out automatically</p>
          </Card>
        </div>
      )}

      {noBillsThisPeriod && (
        <div className="mb-4 flex flex-col gap-3 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[0.95rem] text-amber-900">
            No bills were created for {periodLabel}. If your tenants were living here that month, create them now.
          </p>
          <Button onClick={() => setConfirmGenerate(true)} className="flex-shrink-0">
            <CalendarPlus size={16} /> Create bills for {MONTH_NAMES[month - 1]}
          </Button>
        </div>
      )}
      {generateMessage && (
        <p className="mb-4 rounded-2xl bg-slate-50 px-4 py-3 text-[0.95rem] text-slate-700 ring-1 ring-slate-200" role="status">
          {generateMessage}
        </p>
      )}

      <Card className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => {
                setStatusFilter(f.value);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                statusFilter === f.value
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={resetToCurrentMonth}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
              isCurrentMonth ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Current Month
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={month}
            onChange={(e) => {
              setMonth(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Array.from({ length: 6 }, (_, i) => today.getFullYear() - 3 + i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <form onSubmit={handleSearchSubmit} className="ml-auto flex gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, username, room, or reference"
              className="w-72 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              Search
            </button>
          </form>
        </div>
      </Card>

      {error && (
        <EmptyState title="Unable to load payment data" description="Please try again shortly." />
      )}

      {!error && accounts === null && <TableSkeleton label="Loading payment accounts…" />}

      {!error && accounts !== null && accounts.length === 0 && (
        <EmptyState
          title="No client accounts to bill yet"
          description="Assign a room and monthly rent to a Client in Client Management to start tracking their payments here."
        />
      )}

      {!error && accounts !== null && accounts.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Client</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Room</th>
                  <th className="px-4 py-3">Monthly Rent</th>
                  <th className="hidden px-4 py-3 md:table-cell">Due Date</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="hidden px-4 py-3 2xl:table-cell">Last Payment</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {accounts.map((account, index) => (
                  <tr key={account.client_id} className={`transition-colors hover:bg-slate-50 ${rows.rowProps(account.client_id, index).className}`} style={rows.rowProps(account.client_id, index).style}>
                    <td className="px-4 py-3">
                      <p className="whitespace-nowrap font-medium text-slate-800">{account.client_name}</p>
                      <p className="text-xs text-slate-500">{account.username}</p>
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">
                      {account.room_number ?? "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {account.monthly_rent ? formatCurrency(account.monthly_rent) : "—"}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-slate-600 md:table-cell">
                      {formatDateOnly(account.due_date)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {formatCurrency(account.amount_paid)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-800">
                      {formatCurrency(account.remaining_balance)}
                    </td>
                    <td className="px-4 py-3">
                      {account.status ? (
                        <StatusBadge status={account.status} />
                      ) : (
                        <span className="text-xs text-slate-400">No bill this period</span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-slate-600 2xl:table-cell">
                      {formatDateOnly(account.last_payment_date)}
                    </td>
                    <td className="px-4 py-3">
                      <RowActions>
                        {account.billing_record_id && account.status !== "paid" && (
                          <ActionButton variant="primary" onClick={() => setQuickPayTarget(account)}>
                            Record payment
                          </ActionButton>
                        )}
                        <ActionButton onClick={() => setDetailClientId(account.client_id)}>Details</ActionButton>
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      </>
      )}

      <ConfirmDialog
        open={confirmGenerate}
        title={`Create bills for ${periodLabel}`}
        message={`This creates a ${periodLabel} rent bill for every current tenant who had moved in by then (tenants who already have one are skipped). Each tenant is notified.`}
        confirmLabel="Create bills"
        isConfirming={generating}
        onConfirm={() => void handleGenerate()}
        onCancel={() => setConfirmGenerate(false)}
      />

      <ClientPaymentDetailModal
        open={detailClientId !== null}
        clientId={detailClientId}
        onClose={() => setDetailClientId(null)}
        onChanged={load}
      />

      <RecordPaymentModal
        open={quickPayTarget !== null}
        billingId={quickPayTarget?.billing_record_id ?? null}
        remainingBalance={quickPayTarget?.remaining_balance ?? null}
        onClose={() => setQuickPayTarget(null)}
        onRecorded={() => {
          const id = quickPayTarget?.client_id;
          toast.success("Payment recorded", quickPayTarget ? `${quickPayTarget.client_name}'s balance was updated.` : undefined);
          load();
          if (id) rows.flash(id);
        }}
      />
    </div>
    </FadeIn>
  );
}
