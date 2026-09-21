import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { ConfirmDialog } from "../ConfirmDialog";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import {
  getClientBillingHistory,
  markAsPaid,
  reversePayment,
  type BillingRecordDetail,
  type ClientBillingHistory,
} from "../../services/paymentService";
import { RecordPaymentModal } from "./RecordPaymentModal";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatCurrency(value: string): string {
  return `₱${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

interface ClientPaymentDetailModalProps {
  open: boolean;
  clientId: number | null;
  onClose: () => void;
  onChanged: () => void;
}

export function ClientPaymentDetailModal({
  open,
  clientId,
  onClose,
  onChanged,
}: ClientPaymentDetailModalProps) {
  const [history, setHistory] = useState<ClientBillingHistory | null>(null);
  const [error, setError] = useState(false);

  const [recordPaymentTarget, setRecordPaymentTarget] = useState<BillingRecordDetail | null>(null);
  const [markPaidTarget, setMarkPaidTarget] = useState<BillingRecordDetail | null>(null);
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);
  const [markPaidError, setMarkPaidError] = useState<string | null>(null);

  const [reversingId, setReversingId] = useState<number | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [isReversing, setIsReversing] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);

  function load() {
    if (clientId === null) return;
    setError(false);
    getClientBillingHistory(clientId)
      .then(setHistory)
      .catch(() => setError(true));
  }

  useEffect(() => {
    if (open && clientId !== null) {
      setHistory(null);
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, clientId]);

  function handleMutated() {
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
      handleMutated();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setMarkPaidError(detail ?? "Could not mark this bill as paid.");
    } finally {
      setIsMarkingPaid(false);
    }
  }

  async function handleConfirmReverse() {
    if (reversingId === null) return;
    if (!reverseReason.trim()) {
      setReverseError("A reason is required to reverse a payment.");
      return;
    }
    setIsReversing(true);
    setReverseError(null);
    try {
      await reversePayment(reversingId, reverseReason.trim());
      setReversingId(null);
      setReverseReason("");
      handleMutated();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setReverseError(detail ?? "Could not reverse this payment.");
    } finally {
      setIsReversing(false);
    }
  }

  return (
    <>
      <Modal open={open} onClose={onClose} title={history ? history.client_name : "Payment Account"} size="lg">
        {error && <p className="text-sm text-red-600">Unable to load this client's billing history.</p>}

        {!error && !history && <LoadingSpinner label="Loading billing history..." />}

        {!error && history && (
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-4 text-sm">
              <div>
                <p className="text-slate-500">Username</p>
                <p className="font-medium text-slate-800">{history.username}</p>
              </div>
              <div>
                <p className="text-slate-500">Room</p>
                <p className="font-medium text-slate-800">{history.room_number ?? "—"}</p>
              </div>
              <div>
                <p className="text-slate-500">Monthly Rent</p>
                <p className="font-medium text-slate-800">
                  {history.monthly_rent ? formatCurrency(history.monthly_rent) : "—"}
                </p>
              </div>
            </div>

            {history.billing_records.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                No billing records yet for this client.
              </p>
            ) : (
              <div className="space-y-4">
                {history.billing_records.map((record) => (
                  <div key={record.id} className="rounded-xl border border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
                      <div>
                        <p className="font-medium text-slate-800">
                          {MONTH_NAMES[record.billing_month - 1]} {record.billing_year}
                        </p>
                        <p className="text-xs text-slate-500">Due {record.due_date}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={record.status} />
                        <span className="text-sm text-slate-600">
                          {formatCurrency(record.amount_paid)} / {formatCurrency(record.amount_due)}
                        </span>
                      </div>
                    </div>

                    {record.transactions.length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="text-slate-500">
                            <tr>
                              <th className="px-4 py-2">Date</th>
                              <th className="px-4 py-2">Amount</th>
                              <th className="px-4 py-2">Method</th>
                              <th className="px-4 py-2">Reference</th>
                              <th className="px-4 py-2">Recorded By</th>
                              <th className="px-4 py-2">Status</th>
                              <th className="px-4 py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {record.transactions.map((t) => (
                              <tr key={t.id} className={t.is_reversed ? "opacity-50" : ""}>
                                <td className="px-4 py-2">{t.payment_date}</td>
                                <td className="px-4 py-2">{formatCurrency(t.amount)}</td>
                                <td className="px-4 py-2">{t.method ?? "—"}</td>
                                <td className="px-4 py-2">{t.reference_number ?? "—"}</td>
                                <td className="px-4 py-2">{t.recorded_by.name}</td>
                                <td className="px-4 py-2">
                                  {t.is_reversed ? (
                                    <span className="text-red-600">Reversed</span>
                                  ) : (
                                    <span className="text-emerald-600">Active</span>
                                  )}
                                </td>
                                <td className="px-4 py-2 text-right">
                                  {!t.is_reversed && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReversingId(t.id);
                                        setReverseReason("");
                                        setReverseError(null);
                                      }}
                                      className="text-red-600 hover:underline"
                                    >
                                      Reverse
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {record.status !== "paid" && (
                      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 py-3">
                        <Button variant="secondary" onClick={() => setRecordPaymentTarget(record)}>
                          Record Payment
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setMarkPaidTarget(record);
                            setMarkPaidError(null);
                          }}
                        >
                          Mark as Paid
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <RecordPaymentModal
        open={recordPaymentTarget !== null}
        billingId={recordPaymentTarget?.id ?? null}
        remainingBalance={recordPaymentTarget?.remaining_balance ?? null}
        onClose={() => setRecordPaymentTarget(null)}
        onRecorded={handleMutated}
      />

      <ConfirmDialog
        open={markPaidTarget !== null}
        title="Mark as Paid"
        message={
          markPaidTarget
            ? `Record a payment of ${formatCurrency(
                markPaidTarget.remaining_balance
              )} to fully settle this billing record?`
            : ""
        }
        errorMessage={markPaidError}
        confirmLabel="Mark as Paid"
        isConfirming={isMarkingPaid}
        onConfirm={handleConfirmMarkPaid}
        onCancel={() => setMarkPaidTarget(null)}
      />

      <Modal
        open={reversingId !== null}
        onClose={() => setReversingId(null)}
        title="Reverse Payment"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReversingId(null)} disabled={isReversing}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmReverse} disabled={isReversing}>
              {isReversing ? "Reversing..." : "Reverse Payment"}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">
          This keeps the original payment on record but marks it reversed and recalculates the
          balance. This action is logged.
        </p>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Reason</span>
          <textarea
            rows={2}
            required
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder="e.g. Entered incorrect amount"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        {reverseError && <p className="mt-2 text-sm text-red-600">{reverseError}</p>}
      </Modal>
    </>
  );
}
