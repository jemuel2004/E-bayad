import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import {
  archiveReservation,
  checkReservationDeletion,
  deleteReservation,
  type AdminReservation,
  type ReservationDeletionCheck,
} from "../../services/reservationService";
import { formatDateOnly } from "../../utils/money";

interface DeleteReservationModalProps {
  open: boolean;
  reservation: AdminReservation | null;
  onClose: () => void;
  onDeleted: () => void;
  onArchived: () => void;
}

/**
 * Mirrors DeleteRoomModal's shape: deletion eligibility isn't binary here
 * either, so the Admin may need Cancel, Archive, or Delete depending on
 * what the backend's can_delete_reservation check finds. That check is the
 * single source of truth - this modal never decides on its own.
 */
export function DeleteReservationModal({
  open,
  reservation,
  onClose,
  onDeleted,
  onArchived,
}: DeleteReservationModalProps) {
  const [check, setCheck] = useState<ReservationDeletionCheck | null>(null);
  const [isLoadingCheck, setIsLoadingCheck] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && reservation) {
      setCheck(null);
      setError(null);
      setIsLoadingCheck(true);
      checkReservationDeletion(reservation.id)
        .then(setCheck)
        .catch(() => setError("Could not check whether this reservation can be deleted."))
        .finally(() => setIsLoadingCheck(false));
    }
  }, [open, reservation]);

  async function handleDelete() {
    if (!reservation) return;
    setIsProcessing(true);
    setError(null);
    try {
      await deleteReservation(reservation.id);
      onDeleted();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(
        typeof detail === "string" ? detail : detail?.reason ?? "Could not delete this reservation."
      );
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleArchive() {
    if (!reservation) return;
    setIsProcessing(true);
    setError(null);
    try {
      await archiveReservation(reservation.id);
      onArchived();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(typeof detail === "string" ? detail : "Could not archive this reservation.");
    } finally {
      setIsProcessing(false);
    }
  }

  const canDelete = check?.can_delete === true;
  const canArchive = reservation ? reservation.status !== "pending" && !reservation.is_archived : false;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete Reservation"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isProcessing}>
            Cancel
          </Button>
          {check && !canDelete && canArchive && (
            <Button type="button" onClick={handleArchive} disabled={isProcessing}>
              {isProcessing ? "Archiving..." : "Archive Reservation"}
            </Button>
          )}
          <Button
            type="button"
            variant="danger"
            onClick={handleDelete}
            disabled={isProcessing || isLoadingCheck || !canDelete}
            title={!canDelete && check ? check.reason ?? undefined : undefined}
          >
            {isProcessing ? "Deleting..." : "Delete"}
          </Button>
        </>
      }
    >
      {reservation && (
        <dl className="mb-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div>
            <dt className="text-slate-500">Visitor</dt>
            <dd className="text-slate-800">{reservation.user.name}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Room</dt>
            <dd className="text-slate-800">
              {reservation.room ? `Room ${reservation.room.room_number}` : "No longer linked"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Reservation Date</dt>
            <dd className="text-slate-800">
              {formatDateOnly(reservation.created_at)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Current Status</dt>
            <dd>
              <StatusBadge status={reservation.status} />
            </dd>
          </div>
        </dl>
      )}

      {isLoadingCheck && <LoadingSpinner label="Checking whether this reservation can be deleted..." />}

      {!isLoadingCheck && check && canDelete && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          This will permanently remove this reservation record. This action may not be undone.
        </p>
      )}

      {!isLoadingCheck && check && !canDelete && (
        <div className="space-y-3">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{check.reason}</p>
          <ul className="space-y-1 text-sm text-slate-600">
            {check.is_approved && <li>• This reservation has an approved room assignment</li>}
            {check.has_verified_payment && <li>• It has a verified payment proof on record</li>}
            {check.has_client_link && <li>• It is linked to an active Client account</li>}
          </ul>
          {canArchive ? (
            <p className="text-sm text-slate-600">
              Archiving hides this reservation from the default list while preserving the visitor
              information, payment records, and review history for the Admin.
            </p>
          ) : (
            <p className="text-sm text-slate-600">
              This reservation cannot be deleted or archived while still Pending. Approve, reject,
              or cancel it first.
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </Modal>
  );
}
