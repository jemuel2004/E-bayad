import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../Button";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import {
  archiveRoom,
  checkRoomDeletion,
  deleteRoom,
  type AdminRoom,
  type RoomDeletionCheck,
} from "../../services/roomService";

interface DeleteRoomModalProps {
  open: boolean;
  room: AdminRoom | null;
  onClose: () => void;
  onDeleted: () => void;
  onArchived: () => void;
}

/**
 * Replaces a plain yes/no ConfirmDialog for this one flow because deletion
 * eligibility isn't binary here - the Admin may need Cancel, View
 * Reservations, or Archive Room depending on what's actually blocking
 * deletion. The backend's can_delete_room check is the single source of
 * truth; this modal never decides on its own whether deletion is safe.
 */
export function DeleteRoomModal({ open, room, onClose, onDeleted, onArchived }: DeleteRoomModalProps) {
  const navigate = useNavigate();
  const [check, setCheck] = useState<RoomDeletionCheck | null>(null);
  const [isLoadingCheck, setIsLoadingCheck] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && room) {
      setCheck(null);
      setError(null);
      setIsLoadingCheck(true);
      checkRoomDeletion(room.id)
        .then(setCheck)
        .catch(() => setError("Could not check whether this room can be deleted."))
        .finally(() => setIsLoadingCheck(false));
    }
  }, [open, room]);

  async function handleDelete() {
    if (!room) return;
    setIsProcessing(true);
    setError(null);
    try {
      await deleteRoom(room.id);
      onDeleted();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(typeof detail === "string" ? detail : detail?.reason ?? "Could not delete this room.");
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleArchive() {
    if (!room) return;
    setIsProcessing(true);
    setError(null);
    try {
      await archiveRoom(room.id);
      onArchived();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(typeof detail === "string" ? detail : "Could not archive this room.");
    } finally {
      setIsProcessing(false);
    }
  }

  function handleViewReservations() {
    if (!room) return;
    onClose();
    navigate(`/admin/reservations?search=${encodeURIComponent(room.room_number)}`);
  }

  const canDelete = check?.can_delete === true;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete Room"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isProcessing}>
            Cancel
          </Button>
          {check && !canDelete && check.inactive_reservations > 0 && (
            <Button type="button" variant="secondary" onClick={handleViewReservations}>
              View Reservations
            </Button>
          )}
          {check && !canDelete && (
            <Button type="button" onClick={handleArchive} disabled={isProcessing}>
              {isProcessing ? "Archiving..." : "Archive Room"}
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
      {isLoadingCheck && <LoadingSpinner label="Checking whether this room can be deleted..." />}

      {!isLoadingCheck && check && canDelete && (
        <p className="text-sm text-slate-600">
          Are you sure you want to delete Room {room?.room_number}? This cannot be undone.
        </p>
      )}

      {!isLoadingCheck && check && !canDelete && (
        <div className="space-y-3">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{check.reason}</p>
          <ul className="space-y-1 text-sm text-slate-600">
            {check.pending_reservations > 0 && (
              <li>• {check.pending_reservations} pending reservation(s)</li>
            )}
            {check.approved_reservations > 0 && (
              <li>• {check.approved_reservations} approved reservation(s)</li>
            )}
            {check.inactive_reservations > 0 && (
              <li>• {check.inactive_reservations} cancelled/rejected reservation(s) still linked</li>
            )}
            {check.has_assigned_client && <li>• An active client is assigned to this room</li>}
            {check.has_billing_history && <li>• This room has billing history</li>}
          </ul>
          <p className="text-sm text-slate-600">
            Archiving hides this room from public availability and prevents new reservations
            while keeping all of its history intact for the Admin.
          </p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </Modal>
  );
}
