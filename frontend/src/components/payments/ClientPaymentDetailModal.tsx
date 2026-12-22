import { CalendarClock, ChevronDown, History, Pencil, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { setNextPaymentDate } from "../../services/clientService";
import {
  getClientBillingHistory,
  markAsPaid,
  PAYMENT_SOURCE_LABELS,
  reversePayment,
  type BillingRecordDetail,
  type ClientBillingHistory,
  type PaymentTransaction,
} from "../../services/paymentService";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { formatDateOnly, formatPeso, localTodayIso, paymentProgress } from "../../utils/money";
import { Button } from "../Button";
import { ConfirmDialog } from "../ConfirmDialog";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import { EditPaymentModal } from "./EditPaymentModal";
import { RecordPaymentModal } from "./RecordPaymentModal";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface ClientPaymentDetailModalProps {
  open: boolean;
  clientId: number | null;
  onClose: () => void;
  onChanged: () => void;
}

function overallStatus(history: ClientBillingHistory): string {
  if (history.billing_records.some((r) => r.status === "overdue")) return "overdue";
  return paymentProgress(history.total_due, history.total_paid);
}

function describeEdit(edit: PaymentTransaction["edits"][number]): string {
  const parts: string[] = [];
  if (Number(edit.old_amount) !== Number(edit.new_amount)) {
    parts.push(`${formatPeso(edit.old_amount)} → ${formatPeso(edit.new_amount)}`);
  }
  if (edit.old_payment_date !== edit.new_payment_date) {
    parts.push(`date ${formatDateOnly(edit.old_payment_date)} → ${formatDateOnly(edit.new_payment_date)}`);
  }
  if ((edit.old_method ?? "") !== (edit.new_method ?? "")) {
    parts.push(`method ${edit.old_method ?? "none"} → ${edit.new_method ?? "none"}`);
  }
  if ((edit.old_reference ?? "") !== (edit.new_reference ?? "")) {
    parts.push(`reference ${edit.old_reference ?? "none"} → ${edit.new_reference ?? "none"}`);
  }
  return parts.join(" · ") || "Details updated";
}

export function ClientPaymentDetailModal({ open, clientId, onClose, onChanged }: ClientPaymentDetailModalProps) {
  const [history, setHistory] = useState<ClientBillingHistory | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [recordPaymentTarget, setRecordPaymentTarget] = useState<BillingRecordDetail | null>(null);
  const [editTarget, setEditTarget] = useState<{ transaction: PaymentTransaction; record: BillingRecordDetail } | null>(null);
  const [markPaidTarget, setMarkPaidTarget] = useState<BillingRecordDetail | null>(null);
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);
  const [markPaidError, setMarkPaidError] = useState<string | null>(null);

  const [reverseTarget, setReverseTarget] = useState<PaymentTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [isReversing, setIsReversing] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);

  const [openHistoryId, setOpenHistoryId] = useState<number | null>(null);

  const [nextDate, setNextDate] = useState("");
  const [savingDate, setSavingDate] = useState(false);
  const [dateMessage, setDateMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function load() {
    if (clientId === null) return;
    setError(false);
    getClientBillingHistory(clientId)
      .then((data) => {
        setHistory(data);
        setNextDate(data.next_payment_date ?? "");
      })
      .catch(() => setError(true));
  }

  useEffect(() => {
    if (open && clientId !== null) {
      setHistory(null);
      setNotice(null);
      setDateMessage(null);
      setOpenHistoryId(null);
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clientId]);

  // A payment approved or edited elsewhere (another admin, an online
  // payment) shows up here without reopening the dialog.
  useLiveRefresh(["payments"], () => {
    if (open) load();
  });

  function handleMutated(message?: string) {
    if (message) setNotice(message);
    load();
    onChanged();
  }

  async function handleConfirmMarkPaid() {
    if (!markPaidTarget) return;
    setIsMarkingPaid(true);
    setMarkPaidError(null);
    try {
      await markAsPaid(markPaidTarget.id);
      setMarkPaidTarget(null);
      handleMutated("Bill marked as fully paid.");
    } catch (err) {
      setMarkPaidError(getApiErrorMessage(err, "Could not mark this bill as paid."));
    } finally {
      setIsMarkingPaid(false);
    }
  }

  async function handleConfirmReverse() {
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError("Say why this payment is being reversed.");
      return;
    }
    setIsReversing(true);
    setReverseError(null);
    try {
      await reversePayment(reverseTarget.id, reverseReason.trim());
      setReverseTarget(null);
      setReverseReason("");
      handleMutated(`Payment of ${formatPeso(reverseTarget.amount)} reversed. It stays on record, marked reversed.`);
    } catch (err) {
      setReverseError(getApiErrorMessage(err, "Could not reverse this payment."));
    } finally {
      setIsReversing(false);
    }
  }

  async function saveNextDate(value: string | null) {
    if (clientId === null) return;
    setSavingDate(true);
    setDateMessage(null);
    try {
      const result = await setNextPaymentDate(clientId, value);
      setNextDate(result.next_payment_date ?? "");
      setHistory((h) => (h ? { ...h, next_payment_date: result.next_payment_date } : h));
      setDateMessage({
        ok: true,
        text: result.next_payment_date
          ? `Saved. The tenant now sees ${formatDateOnly(result.next_payment_date)} on their dashboard.`
          : "Cleared. The tenant sees “not scheduled yet”.",
      });
      onChanged();
    } catch (err) {
      setDateMessage({ ok: false, text: getApiErrorMessage(err, "Couldn't save the date. Please try again.") });
    } finally {
      setSavingDate(false);
    }
  }

  const firstName = history?.client_name.split(" ")[0] ?? "the tenant";
  const savedDate = history?.next_payment_date ?? "";

  return (
    <>
      <Modal open={open} onClose={onClose} title={history ? history.client_name : "Payments & balance"} size="lg">
        {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">Couldn't load this client's payments. Please try again.</p>}
        {!error && !history && <LoadingSpinner label="Loading payments..." />}

        {!error && history && (
          <div className="space-y-6">
            <p className="-mt-2 text-sm text-slate-500">
              @{history.username}
              {history.room_number && <> · Room {history.room_number}</>}
              {history.monthly_rent && <> · {formatPeso(history.monthly_rent)} a month</>}
            </p>

            {notice && (
              <p className="rounded-xl bg-emerald-50 px-4 py-3 text-[0.95rem] text-emerald-800 ring-1 ring-emerald-200" role="status">
                {notice}
              </p>
            )}

            {/* Totals across every bill - the same figures the tenant sees. */}
            <section aria-label="Balance summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Total room payment", value: formatPeso(history.total_due) },
                { label: "Total paid", value: formatPeso(history.total_paid) },
                { label: "Remaining balance", value: formatPeso(history.remaining_balance), strong: true },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{stat.label}</p>
                  <p className={`mt-1 text-lg font-bold ${stat.strong ? "text-brand-700" : "text-slate-800"}`}>{stat.value}</p>
                </div>
              ))}
              <div className="rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</p>
                <div className="mt-1.5">
                  <StatusBadge status={overallStatus(history)} />
                </div>
              </div>
            </section>

            {/* Next payment date - set by the admin, shown on the tenant's dashboard. */}
            <section className="rounded-2xl border border-slate-200 p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-slate-800">Next payment date</h3>
                  <p className="text-sm text-slate-500">
                    Shown on {firstName}'s dashboard. {savedDate ? `Currently ${formatDateOnly(savedDate)}.` : "Not set yet."}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      min={localTodayIso()}
                      value={nextDate}
                      onChange={(e) => {
                        setNextDate(e.target.value);
                        setDateMessage(null);
                      }}
                      aria-label="Next payment date"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                    />
                    <Button onClick={() => void saveNextDate(nextDate)} disabled={savingDate || !nextDate || nextDate === savedDate}>
                      {savingDate ? "Saving…" : "Save date"}
                    </Button>
                    {savedDate && (
                      <Button variant="secondary" onClick={() => void saveNextDate(null)} disabled={savingDate}>
                        Clear
                      </Button>
                    )}
                  </div>
                  {dateMessage && (
                    <p className={`mt-2 text-sm ${dateMessage.ok ? "text-emerald-700" : "text-rose-600"}`} role="status">
                      {dateMessage.text}
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section aria-label="Bills and payments" className="space-y-4">
              <h3 className="font-semibold text-slate-800">Bills and payments</h3>
              {history.billing_records.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-[0.95rem] text-slate-500">
                  No bills yet. The first bill is created when the reservation payment is approved, or on the next billing run.
                </p>
              ) : (
                history.billing_records.map((record) => (
                  <article key={record.id} className="overflow-hidden rounded-2xl border border-slate-200">
                    <header className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-4 py-3">
                      <div>
                        <p className="font-semibold text-slate-800">
                          {MONTH_NAMES[record.billing_month - 1]} {record.billing_year}
                        </p>
                        <p className="text-sm text-slate-500">Due {formatDateOnly(record.due_date)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <span className="text-slate-600">
                          <span className="font-semibold text-slate-800">{formatPeso(record.amount_paid)}</span> of{" "}
                          {formatPeso(record.amount_due)} paid
                          {Number(record.remaining_balance) > 0 && (
                            <span className="text-slate-500"> · {formatPeso(record.remaining_balance)} left</span>
                          )}
                        </span>
                        <StatusBadge status={record.status} />
                      </div>
                    </header>

                    {record.transactions.length === 0 ? (
                      <p className="px-4 py-4 text-sm text-slate-500">No payments recorded for this bill yet.</p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {record.transactions.map((t) => {
                          const historyOpen = openHistoryId === t.id;
                          return (
                            <li key={t.id} className={`px-4 py-3 ${t.is_reversed ? "bg-slate-50/60" : ""}`}>
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className={`text-base font-semibold ${t.is_reversed ? "text-slate-400 line-through" : "text-slate-800"}`}>
                                      {formatPeso(t.amount)}
                                    </span>
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                                      {PAYMENT_SOURCE_LABELS[t.source] ?? "Payment"}
                                    </span>
                                    {t.is_reversed && <StatusBadge status="reversed" />}
                                    {t.edits.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setOpenHistoryId(historyOpen ? null : t.id)}
                                        aria-expanded={historyOpen}
                                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
                                      >
                                        <History className="h-3 w-3" />
                                        Edited {t.edits.length === 1 ? "once" : `${t.edits.length} times`}
                                        <ChevronDown className={`h-3 w-3 transition-transform ${historyOpen ? "rotate-180" : ""}`} />
                                      </button>
                                    )}
                                  </div>
                                  <p className="mt-1 text-sm text-slate-500">
                                    {formatDateOnly(t.payment_date)}
                                    {t.method && <> · {t.method}</>}
                                    {t.reference_number && <> · Ref {t.reference_number}</>}
                                    {" · by "}
                                    {t.recorded_by.name}
                                  </p>
                                  {t.is_reversed && t.reversal_reason && (
                                    <p className="mt-1 text-sm text-rose-700">Reversed: {t.reversal_reason}</p>
                                  )}
                                </div>
                                {!t.is_reversed && (
                                  <div className="flex flex-shrink-0 gap-2">
                                    <Button variant="secondary" className="min-h-10" onClick={() => setEditTarget({ transaction: t, record })}>
                                      <Pencil className="h-4 w-4" /> Edit
                                    </Button>
                                    <Button
                                      variant="secondary"
                                      className="min-h-10 text-rose-700!"
                                      onClick={() => {
                                        setReverseTarget(t);
                                        setReverseReason("");
                                        setReverseError(null);
                                      }}
                                    >
                                      <Undo2 className="h-4 w-4" /> Reverse
                                    </Button>
                                  </div>
                                )}
                              </div>
                              {historyOpen && (
                                <ol className="mt-3 space-y-2 border-l-2 border-amber-200 pl-3">
                                  {t.edits.map((edit) => (
                                    <li key={edit.id} className="text-sm">
                                      <p className="font-medium text-slate-700">{describeEdit(edit)}</p>
                                      <p className="text-slate-500">
                                        “{edit.reason}” · {edit.edited_by?.name ?? "Admin"} ·{" "}
                                        {new Date(edit.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                                      </p>
                                    </li>
                                  ))}
                                </ol>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {record.status !== "paid" && (
                      <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-4 py-3">
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setMarkPaidTarget(record);
                            setMarkPaidError(null);
                          }}
                        >
                          Mark as fully paid
                        </Button>
                        <Button onClick={() => setRecordPaymentTarget(record)}>Record a payment</Button>
                      </footer>
                    )}
                  </article>
                ))
              )}
            </section>
          </div>
        )}
      </Modal>

      <RecordPaymentModal
        open={recordPaymentTarget !== null}
        billingId={recordPaymentTarget?.id ?? null}
        remainingBalance={recordPaymentTarget?.remaining_balance ?? null}
        onClose={() => setRecordPaymentTarget(null)}
        onRecorded={() => handleMutated("Payment recorded. The balance was updated.")}
      />

      <EditPaymentModal target={editTarget} onClose={() => setEditTarget(null)} onSaved={(message) => handleMutated(message)} />

      <ConfirmDialog
        open={markPaidTarget !== null}
        title="Mark as fully paid"
        message={
          markPaidTarget
            ? `This records a payment of ${formatPeso(markPaidTarget.remaining_balance)} dated today, settling the ${
                MONTH_NAMES[markPaidTarget.billing_month - 1]
              } bill. Use "Record a payment" instead if they paid a different amount.`
            : ""
        }
        errorMessage={markPaidError}
        confirmLabel="Mark as fully paid"
        isConfirming={isMarkingPaid}
        onConfirm={handleConfirmMarkPaid}
        onCancel={() => setMarkPaidTarget(null)}
      />

      <Modal
        open={reverseTarget !== null}
        onClose={() => setReverseTarget(null)}
        title="Reverse payment"
        closeOnBackdrop={!isReversing}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReverseTarget(null)} disabled={isReversing}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmReverse} disabled={isReversing || !reverseReason.trim()}>
              {isReversing ? "Reversing…" : "Reverse payment"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[0.95rem] text-slate-600">
          {reverseTarget && <>The {formatPeso(reverseTarget.amount)} payment </>}stays on record but no longer counts
          toward the balance. Use this when a payment was entered by mistake or didn't go through. To fix only the
          amount, use Edit instead.
        </p>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Reason (required)</span>
          <textarea
            rows={2}
            value={reverseReason}
            maxLength={500}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder="e.g. Recorded twice by mistake"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </label>
        {reverseError && <p className="mt-2 text-sm text-rose-600">{reverseError}</p>}
      </Modal>
    </>
  );
}
