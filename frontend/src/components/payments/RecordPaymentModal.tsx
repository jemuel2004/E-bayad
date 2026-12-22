import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { recordPayment } from "../../services/paymentService";
import { formatPeso, localTodayIso, toCentavos } from "../../utils/money";

interface RecordPaymentModalProps {
  open: boolean;
  billingId: number | null;
  remainingBalance: string | null;
  onClose: () => void;
  onRecorded: () => void;
}

const todayIso = localTodayIso;

export function RecordPaymentModal({
  open,
  billingId,
  remainingBalance,
  onClose,
  onRecorded,
}: RecordPaymentModalProps) {
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayIso());
  const [method, setMethod] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; payment_date?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setAmount("");
      setPaymentDate(todayIso());
      setMethod("");
      setReferenceNumber("");
      setNote("");
      setFieldErrors({});
      setError(null);
    }
  }, [open, billingId]);

  function handleAmountChange(raw: string) {
    if (raw === "" || /^\d*\.?\d*$/.test(raw)) {
      setAmount(raw);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (billingId === null) return;

    setError(null);
    const trimmed = amount.trim();
    const amountNumber = Number(trimmed);
    const amountError =
      trimmed === ""
        ? "Payment amount is required."
        : !Number.isFinite(amountNumber) || amountNumber <= 0
          ? "Enter a valid amount greater than zero."
          : remainingBalance !== null && toCentavos(trimmed) > toCentavos(remainingBalance)
            ? `That's more than what's left on this bill (${formatPeso(remainingBalance)}).`
            : undefined;
    const dateError = paymentDate === "" ? "Payment date is required." : undefined;

    if (amountError || dateError) {
      setFieldErrors({ amount: amountError, payment_date: dateError });
      return;
    }
    setFieldErrors({});

    setIsSaving(true);
    try {
      await recordPayment(billingId, {
        amount: amountNumber,
        payment_date: paymentDate,
        method: method.trim() || null,
        reference_number: referenceNumber.trim() || null,
        note: note.trim() || null,
      });
      onRecorded();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not record this payment. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Payment"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form="record-payment-form" disabled={isSaving}>
            {isSaving ? "Saving..." : "Record Payment"}
          </Button>
        </>
      }
    >
      <form id="record-payment-form" onSubmit={handleSubmit} className="space-y-4">
        {remainingBalance && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Remaining balance: <span className="font-medium text-slate-800">{formatPeso(remainingBalance)}</span>
          </p>
        )}

        <div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Amount</span>
            <input
              required
              type="text"
              inputMode="decimal"
              placeholder="Enter amount paid"
              value={amount}
              onChange={(e) => handleAmountChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          {fieldErrors.amount && <p className="mt-1 text-sm text-red-600">{fieldErrors.amount}</p>}
        </div>

        <div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Payment Date</span>
            <input
              required
              type="date"
              max={todayIso()}
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          {fieldErrors.payment_date && (
            <p className="mt-1 text-sm text-red-600">{fieldErrors.payment_date}</p>
          )}
        </div>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Payment Method</span>
          <input
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            placeholder="Cash, GCash, Bank Transfer..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Reference Number</span>
          <input
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder="Optional"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Note</span>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
