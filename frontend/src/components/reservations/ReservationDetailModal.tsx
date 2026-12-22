import { Image } from "lucide-react";
import { useState } from "react";
import { getProofImagePath } from "../../services/reservationService";
import type { AdminReservation } from "../../services/reservationService";
import { ImagePreviewModal } from "../ImagePreviewModal";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import { formatDateOnly, formatDateTime, formatPeso } from "../../utils/money";

interface ReservationDetailModalProps {
  open: boolean;
  reservation: AdminReservation | null;
  onClose: () => void;
}

export function ReservationDetailModal({ open, reservation, onClose }: ReservationDetailModalProps) {
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!reservation) return null;

  const payment = reservation.down_payment;

  return (
    <Modal open={open} onClose={onClose} title="Reservation Details" size="lg">
      <div className="grid gap-6 sm:grid-cols-2">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Visitor</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-slate-500">Name</dt>
              <dd className="text-slate-800">{reservation.user.name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Google Email</dt>
              <dd className="text-slate-800">{reservation.user.email}</dd>
            </div>
          </dl>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Room</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-slate-500">Room</dt>
              <dd className="text-slate-800">
                {reservation.room
                  ? `Room ${reservation.room.room_number} — ${reservation.room.type}`
                  : "Room no longer linked (removed by Admin)"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Preferred Move-In Date</dt>
              <dd className="text-slate-800">{formatDateOnly(reservation.move_in_date)}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Reservation Date</dt>
              <dd className="text-slate-800">
                {formatDateOnly(reservation.created_at)}
              </dd>
            </div>
          </dl>
        </section>

        <section className="sm:col-span-2">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Down Payment</h3>
          {payment ? (
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-slate-500">Required Amount</dt>
                <dd className="text-slate-800">₱400.00</dd>
              </div>
              <div>
                <dt className="text-slate-500">Submitted Amount</dt>
                <dd className="text-slate-800">{formatPeso(payment.amount)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment Method</dt>
                <dd className="text-slate-800">{payment.method ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Reference Number</dt>
                <dd className="text-slate-800">{payment.reference_number ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Proof Submitted</dt>
                <dd className="text-slate-800">
                  {formatDateTime(payment.proof_submitted_at)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment Verification Status</dt>
                <dd>
                  <StatusBadge status={payment.status} />
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-2">
                <dt className="mb-1 text-slate-500">Proof of Payment</dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <Image className="h-4 w-4" aria-hidden="true" />
                    View Proof
                  </button>
                </dd>
              </div>
              {payment.status === "rejected" && payment.proof_rejection_reason && (
                <div className="col-span-2 sm:col-span-4">
                  <dt className="text-slate-500">Proof Rejection Reason</dt>
                  <dd className="text-red-700">{payment.proof_rejection_reason}</dd>
                </div>
              )}
            </dl>
          ) : (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <StatusBadge status="no_proof" />
              No payment proof has been submitted yet.
            </div>
          )}
        </section>

        {reservation.notes && (
          <section className="sm:col-span-2">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">Notes</h3>
            <p className="text-sm text-slate-700">{reservation.notes}</p>
          </section>
        )}

        {reservation.rejection_reason && (
          <section className="sm:col-span-2">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">Rejection Reason</h3>
            <p className="text-sm text-red-700">{reservation.rejection_reason}</p>
          </section>
        )}

        <section className="sm:col-span-2">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Reservation Status</h3>
          <StatusBadge status={reservation.status} />
        </section>
      </div>

      {payment && (
        <ImagePreviewModal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          imagePath={getProofImagePath(reservation.id)}
          title={`Payment Proof — ${reservation.user.name}`}
        />
      )}
    </Modal>
  );
}
