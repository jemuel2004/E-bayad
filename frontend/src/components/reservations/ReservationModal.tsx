import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import {
  cancelReservation,
  createReservation,
  getDownPaymentAmount,
  submitDownPayment,
} from "../../services/reservationService";
import type { Room } from "../../services/roomService";
import { AmountPaidField } from "./AmountPaidField";
import { amountPaidError } from "./amountPaid";
import { PaymentProofField } from "./PaymentProofField";
import { PaymentChannels } from "../payments/PaymentChannels";
import { formatPeso, localTodayIso } from "../../utils/money";

type Step = "form" | "payment" | "success";

interface ReservationModalProps {
  open: boolean;
  room: Room;
  onClose: () => void;
}

const todayIso = localTodayIso;

export function ReservationModal({ open, room, onClose }: ReservationModalProps) {
  const [step, setStep] = useState<Step>("form");
  const [moveInDate, setMoveInDate] = useState("");
  const [notes, setNotes] = useState("");
  const [reservationId, setReservationId] = useState<number | null>(null);

  const [downPaymentAmount, setDownPaymentAmount] = useState<number | null>(null);
  const [amountPaid, setAmountPaid] = useState("");
  const [showAmountErrors, setShowAmountErrors] = useState(false);
  const [method, setMethod] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setStep("form");
      setMoveInDate("");
      setNotes("");
      setReservationId(null);
      setMethod("");
      setReferenceNumber("");
      setProofFile(null);
      setProofPreviewUrl(null);
      setProofError(null);
      setError(null);
      setAmountPaid("");
      setShowAmountErrors(false);
      // The minimum comes from Settings - no amount is assumed if it can't load.
      getDownPaymentAmount()
        .then((amount) => {
          setDownPaymentAmount(amount);
          setAmountPaid((current) => current || (amount > 0 ? String(Number(amount)) : ""));
        })
        .catch(() => setDownPaymentAmount(null));
    }
  }, [open, room.id]);

  // The local preview is a blob: URL of the file the visitor picked -
  // nothing is uploaded to the server until the form is actually
  // submitted, so cancelling or closing mid-flow never leaves an orphaned
  // upload on disk.
  useEffect(() => {
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  async function handleSubmitForm(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const reservation = await createReservation(room.id, moveInDate || undefined, notes || undefined);
      setReservationId(reservation.id);
      setStep("payment");
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not submit your reservation. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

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

  async function handleSubmitPayment(event: React.FormEvent) {
    event.preventDefault();
    if (reservationId === null) return;
    if (amountPaidError(amountPaid, room.price ?? null)) {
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
      await submitDownPayment(reservationId, {
        amount: amountPaid.trim(),
        method: method || undefined,
        referenceNumber: referenceNumber || undefined,
        file: proofFile,
      });
      setStep("success");
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not record your down payment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleClose() {
    // Leaving mid-flow: release the draft reservation rather than leaving a
    // silent, proof-less Pending record behind.
    if (step === "payment" && reservationId !== null) {
      await cancelReservation(reservationId).catch(() => undefined);
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        step === "form"
          ? "Reserve This Room"
          : step === "payment"
            ? "Down Payment Required"
            : "Reservation Submitted"
      }
      footer={
        step === "form" ? (
          <>
            <Button type="button" variant="secondary" onClick={handleClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" form="reservation-form" disabled={isSubmitting}>
              {isSubmitting ? "Submitting..." : "Continue to Payment"}
            </Button>
          </>
        ) : step === "payment" ? (
          <>
            <Button type="button" variant="secondary" onClick={handleClose} disabled={isSubmitting}>
              Cancel Reservation
            </Button>
            <Button type="submit" form="down-payment-form" disabled={isSubmitting || !proofFile}>
              {isSubmitting ? "Submitting..." : "Submit Down Payment"}
            </Button>
          </>
        ) : (
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      {step === "form" && (
        <form id="reservation-form" onSubmit={handleSubmitForm} className="space-y-4">
          <p className="text-sm text-slate-600">
            Room {room.room_number} — {room.type}
          </p>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Preferred Move-In Date</span>
            <input
              type="date"
              min={todayIso()}
              value={moveInDate}
              onChange={(e) => setMoveInDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Notes (optional)</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the Admin should know about your request"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </form>
      )}

      {step === "payment" && (
        <form id="down-payment-form" onSubmit={handleSubmitPayment} className="space-y-4">
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
            {downPaymentAmount !== null
              ? `A down payment of at least ${formatPeso(downPaymentAmount)} completes your reservation request.`
              : "A down payment completes your reservation request."}{" "}
            Send it to one of the accounts below, then enter how much you sent and upload your receipt.
          </p>
          <PaymentChannels />
          <AmountPaidField
            value={amountPaid}
            onChange={setAmountPaid}
            minimum={downPaymentAmount}
            maximum={room.price ?? null}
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
      )}

      {step === "success" && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Your reservation request has been submitted and is now Pending review. The Admin will
          verify your down payment and get back to you.
        </p>
      )}
    </Modal>
  );
}
