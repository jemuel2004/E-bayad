import { useEffect, useMemo, useState } from "react";
import { useSiteSettings } from "../../context/SiteSettingsContext";
import type { Payment } from "../../services/clientDashboardService";
import { submitRentPayment } from "../../services/rentPaymentService";
import { getApiErrorMessage } from "../../utils/errorMessage";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { PaymentProofField } from "../reservations/PaymentProofField";
import { PaymentChannels } from "./PaymentChannels";

interface PayRentModalProps {
  open: boolean;
  bill: Payment | null;
  onClose: () => void;
  onSubmitted: () => void;
}

function peso(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

function period(bill: Payment): string {
  return bill.billing_month && bill.billing_year
    ? new Date(bill.billing_year, bill.billing_month - 1, 1).toLocaleString("en-PH", { month: "long", year: "numeric" })
    : "this bill";
}

export function PayRentModal({ open, bill, onClose, onSubmitted }: PayRentModalProps) {
  const { settings } = useSiteSettings();
  const methods = useMemo(() => settings?.payment.online_methods ?? ["GCash", "Maya", "Bank transfer", "Other"], [settings]);
  const allowed = bill ? Math.max(0, Math.round((bill.remaining - bill.pending_amount) * 100) / 100) : 0;

  const [method, setMethod] = useState(methods[0]);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMethod(methods[0]);
    setAmount(allowed ? allowed.toFixed(2) : "");
    setReference("");
    setNote("");
    setFile(null);
    setPreview(null);
    setFileError(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bill?.id]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  if (!bill) return null;

  const numericAmount = Number(amount);
  const amountError =
    amount && (Number.isNaN(numericAmount) || numericAmount <= 0)
      ? "Enter the amount you paid."
      : numericAmount > allowed
        ? `The most you can send for this bill is ${peso(allowed)}.`
        : null;

  async function submit() {
    if (!bill || !file) {
      setFileError("Attach a screenshot of your payment receipt.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitRentPayment(bill.id, {
        amount: numericAmount.toFixed(2),
        method,
        reference_number: reference.trim(),
        note: note.trim() || undefined,
        file,
      });
      onSubmitted();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Your payment couldn't be sent. Please try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = !submitting && !amountError && numericAmount > 0 && reference.trim().length >= 4 && Boolean(file);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Pay ${period(bill)} rent`}
      size="lg"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!canSubmit}>
            {submitting ? "Sending…" : "Send for verification"}
          </Button>
        </>
      }
    >
      <ol className="mb-5 grid gap-2 text-sm sm:grid-cols-3">
        {["Send the money using one of the accounts below.", "Take a screenshot of the receipt.", "Fill in the details and send. The admin will verify it."].map((step, i) => (
          <li key={step} className="flex items-start gap-2 rounded-2xl bg-slate-50 px-3 py-2.5 text-slate-600">
            <span className="inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
            {step}
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-700">Send your payment to</p>
          <PaymentChannels />
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl bg-brand-50 px-4 py-3">
            <p className="text-sm text-brand-800">Balance for {period(bill)}</p>
            <p className="font-display text-2xl font-bold text-brand-900">{peso(bill.remaining)}</p>
            {bill.pending_amount > 0 && (
              <p className="mt-1 text-sm text-amber-700">{peso(bill.pending_amount)} already sent and waiting for verification.</p>
            )}
          </div>

          <div className="block" role="group" aria-labelledby="pay-method-label">
            <span id="pay-method-label" className="mb-1.5 block text-sm font-semibold text-slate-700">How did you pay?</span>
            <div className="flex flex-wrap gap-2">
              {methods.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  aria-pressed={method === m}
                  className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                    method === m ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Amount paid (₱)</span>
            <input
              type="number"
              inputMode="decimal"
              min={1}
              step="0.01"
              max={allowed}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
            {amountError && <span className="mt-1 block text-sm text-rose-600">{amountError}</span>}
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Reference number</span>
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={100}
              placeholder="From your GCash / bank receipt"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          </label>

          <PaymentProofField
            hint="Screenshot of your GCash, Maya or bank receipt (JPG, PNG or WEBP, up to 5MB)."
            file={file}
            previewUrl={preview}
            error={fileError}
            onSelect={(selected, url) => {
              setFile(selected);
              setPreview(url);
              setFileError(null);
            }}
            onError={setFileError}
            onRemove={() => {
              setFile(null);
              setPreview(null);
            }}
          />

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
              Note for the admin <span className="font-normal text-slate-400">(optional)</span>
            </span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="e.g. Paid from my sister's GCash"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-[0.95rem] focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
            />
          </label>

          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        </div>
      </div>
    </Modal>
  );
}
