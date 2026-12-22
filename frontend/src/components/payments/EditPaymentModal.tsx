import { useEffect, useMemo, useState } from "react";
import {
  editPayment,
  PAYMENT_SOURCE_LABELS,
  type BillingRecordDetail,
  type PaymentTransaction,
} from "../../services/paymentService";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { formatPeso, fromCentavos, localTodayIso, paymentProgress, toCentavos } from "../../utils/money";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";

interface EditPaymentModalProps {
  /** The payment being corrected, together with the bill it belongs to. */
  target: { transaction: PaymentTransaction; record: BillingRecordDetail } | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[0.95rem] text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

/**
 * Corrects a recorded payment - e.g. the down payment actually received was
 * ₱500, not ₱400. The server keeps the old values in the payment's edit
 * history and recalculates the balance from every recorded payment.
 */
export function EditPaymentModal({ target, onClose, onSaved }: EditPaymentModalProps) {
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const transaction = target?.transaction ?? null;
  const record = target?.record ?? null;

  useEffect(() => {
    if (!transaction) return;
    setAmount(String(Number(transaction.amount)));
    setPaymentDate(transaction.payment_date);
    setMethod(transaction.method ?? "");
    setReference(transaction.reference_number ?? "");
    setReason("");
    setError(null);
  }, [transaction]);

  // Everything is computed in centavos so ₱0.10 + ₱0.20 never drifts.
  const numbers = useMemo(() => {
    if (!transaction || !record) return null;
    const due = toCentavos(record.amount_due);
    const otherPaid = toCentavos(record.amount_paid) - toCentavos(transaction.amount);
    const maxForThis = Math.max(due - otherPaid, 0);
    const entered = amount.trim() === "" ? null : toCentavos(amount);
    const paidAfter = otherPaid + (entered ?? 0);
    return { due, otherPaid, maxForThis, entered, paidAfter, remainingAfter: Math.max(due - paidAfter, 0) };
  }, [transaction, record, amount]);

  if (!transaction || !record || !numbers) return null;

  const amountProblem =
    numbers.entered === null
      ? "Enter the amount actually received."
      : !/^\d+(\.\d{1,2})?$/.test(amount.trim())
        ? "Use numbers only, with up to two decimals."
        : numbers.entered <= 0
          ? "The amount must be more than ₱0. To cancel this payment completely, close this and choose Reverse - it keeps the record."
          : numbers.entered > numbers.maxForThis
            ? `That's more than this bill allows. The most this payment can be is ${formatPeso(fromCentavos(numbers.maxForThis))}.`
            : null;

  const unchanged =
    numbers.entered === toCentavos(transaction.amount) &&
    paymentDate === transaction.payment_date &&
    (method.trim() || null) === (transaction.method ?? null) &&
    (reference.trim() || null) === (transaction.reference_number ?? null);

  const canSave = !amountProblem && !unchanged && reason.trim().length > 0 && paymentDate !== "" && !saving;

  async function save() {
    if (!transaction || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      await editPayment(transaction.id, {
        amount: amount.trim(),
        payment_date: paymentDate,
        method: method.trim() || null,
        reference_number: reference.trim() || null,
        reason: reason.trim(),
      });
      onSaved(
        numbers && numbers.entered !== toCentavos(transaction.amount)
          ? `Payment changed from ${formatPeso(transaction.amount)} to ${formatPeso(amount)}. The balance was recalculated.`
          : "Payment details updated.",
      );
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't save this change. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  const statusAfter = paymentProgress(numbers.due, numbers.paidAfter);

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit payment"
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!canSave}>
            {saving ? "Saving…" : "Save change"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[0.95rem] text-slate-600">
          {PAYMENT_SOURCE_LABELS[transaction.source] ?? "Payment"} of {formatPeso(transaction.amount)} recorded by{" "}
          {transaction.recorded_by.name}. The original amount stays in this payment's history.
        </p>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Amount received</span>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-500">₱</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                const raw = e.target.value.replace(/,/g, "");
                if (raw === "" || /^\d*\.?\d{0,2}$/.test(raw)) setAmount(raw);
              }}
              className={`${inputClass} pl-8 text-lg font-semibold`}
              aria-describedby="edit-amount-help"
              autoFocus
            />
          </div>
          <p id="edit-amount-help" className={`mt-1.5 text-sm ${amountProblem && amount !== "" ? "text-rose-600" : "text-slate-500"}`}>
            {amountProblem && amount !== ""
              ? amountProblem
              : `Up to ${formatPeso(fromCentavos(numbers.maxForThis))} (bill total ${formatPeso(record.amount_due)}${
                  numbers.otherPaid > 0 ? `, other payments ${formatPeso(fromCentavos(numbers.otherPaid))}` : ""
                }).`}
          </p>
        </label>

        {/* Only preview a balance the server would actually accept. */}
        <div className={`rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 ${amountProblem ? "hidden" : ""}`}>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-slate-500">Bill total</dt>
              <dd className="mt-0.5 font-semibold text-slate-800">{formatPeso(record.amount_due)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Paid after change</dt>
              <dd className="mt-0.5 font-semibold text-slate-800">{formatPeso(fromCentavos(numbers.paidAfter))}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Remaining</dt>
              <dd className="mt-0.5 font-semibold text-slate-800">{formatPeso(fromCentavos(numbers.remainingAfter))}</dd>
            </div>
          </dl>
          <div className="mt-3 flex items-center gap-2 text-sm text-slate-600">
            Status after saving: <StatusBadge status={statusAfter} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Payment date</span>
            <input
              type="date"
              max={localTodayIso()}
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Method</span>
            <input
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              placeholder="Cash, GCash, bank transfer…"
              maxLength={50}
              className={inputClass}
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">Reference number</span>
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Optional"
            maxLength={100}
            className={inputClass}
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-slate-700">
            Why are you changing it? <span className="font-normal text-slate-500">(required, kept in the history)</span>
          </span>
          <textarea
            rows={2}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. They paid ₱500 in cash, not ₱400"
            className={inputClass}
          />
        </label>

        {unchanged && <p className="text-sm text-slate-500">Change at least one detail to save.</p>}
        {error && (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
