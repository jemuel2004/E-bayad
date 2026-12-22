import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { getDownPaymentAmount, submitDownPayment, type Reservation } from "../../services/reservationService";
import { AmountPaidField } from "./AmountPaidField";
import { amountPaidError } from "./amountPaid";
import { PaymentProofField } from "./PaymentProofField";

interface ResubmitProofModalProps {
  open: boolean;
  reservation: Reservation | null;
  onClose: () => void;
  onSubmitted: () => void;
}

/**
 * Lets a visitor upload a replacement proof after an Admin rejects the
 * previous one - reuses the same required-proof field and the same
 * submit-down-payment endpoint/service call as the initial reservation
 * flow (it updates the existing payment row in place; the backend guards
 * against creating a second one).
 */
export function ResubmitProofModal({ open, reservation, onClose, onSubmitted }: ResubmitProofModalProps) {
  const [method, setMethod] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [minimum, setMinimum] = useState<number | null>(null);
  const [showAmountErrors, setShowAmountErrors] = useState(false);
  const [referenceNumber, setReferenceNumber] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      // Start from what they said they sent last time.
      setAmountPaid(reservation?.down_payment?.amount ? String(Number(reservation.down_payment.amount)) : "");
      setShowAmountErrors(false);
      getDownPaymentAmount().then(setMinimum).catch(() => setMinimum(null));
      setMethod("");
      setReferenceNumber("");
      setProofFile(null);
      setProofPreviewUrl(null);
      setProofError(null);
      setError(null);
    }
    // Reset only when the dialog opens for a reservation, not on every re-render of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reservation?.id]);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  function handleProofSelect(file: File, previewUrl: string) {
    setProofError(null);
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(file);
    setProofPreviewUrl(previewUrl);
  }

  function handleRemoveProof() {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(null);
    setProofPreviewUrl(null);
    setProofError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!reservation) return;
    if (amountPaidError(amountPaid, reservation.room?.price ?? null)) {
      setShowAmountErrors(true);
      return;
    }
    if (!proofFile) {
      setError("Please upload your payment proof before submitting your reservation.");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await submitDownPayment(reservation.id, {
        amount: amountPaid.trim(),
        method: method || undefined,
        referenceNumber: referenceNumber || undefined,
        file: proofFile,
      });
      onSubmitted();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not submit your replacement proof. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!reservation) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload Replacement Proof"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" form="resubmit-proof-form" disabled={isSubmitting || !proofFile}>
            {isSubmitting ? "Submitting..." : "Submit Replacement Proof"}
          </Button>
        </>
      }
    >
      <form id="resubmit-proof-form" onSubmit={handleSubmit} className="space-y-4">
        {reservation.down_payment?.proof_rejection_reason && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            Your previous proof was rejected: {reservation.down_payment.proof_rejection_reason}
          </p>
        )}
        <AmountPaidField
          value={amountPaid}
          onChange={setAmountPaid}
          minimum={minimum}
          maximum={reservation.room?.price ?? null}
          showErrors={showAmountErrors}
        />
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Payment Method</span>
          <input
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            placeholder="GCash, Bank Transfer..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Reference Number</span>
          <input
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder="Transaction reference"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <PaymentProofField
          file={proofFile}
          previewUrl={proofPreviewUrl}
          error={proofError}
          onSelect={handleProofSelect}
          onError={setProofError}
          onRemove={handleRemoveProof}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
