import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import {
  REMOVAL_REASONS,
  checkoutClient,
  transferClient,
} from "../../services/clientService";
import { listRooms, type Room, type RoomOccupant } from "../../services/roomService";
import { formatDateOnly, localTodayIso } from "../../utils/money";

interface RemoveOccupantModalProps {
  open: boolean;
  room: { id: number; room_number: string } | null;
  occupant: RoomOccupant | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function formatCurrency(value: number): string {
  return `₱${value.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

const todayIso = localTodayIso;

/**
 * Single modal for every way a Client leaves a room. "Transferred to
 * Another Room" drives the same one-transaction transfer_client service
 * used elsewhere; every other reason drives checkout_client. Neither path
 * deletes the Client account, payment history, or billing records - only
 * the active room assignment changes.
 */
export function RemoveOccupantModal({
  open,
  room,
  occupant,
  onClose,
  onSuccess,
}: RemoveOccupantModalProps) {
  const [reason, setReason] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [moveOutDate, setMoveOutDate] = useState(todayIso());
  const [destinationRoomId, setDestinationRoomId] = useState("");
  const [destinationRooms, setDestinationRooms] = useState<Room[] | null>(null);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isTransfer = reason === "Transferred to Another Room";

  useEffect(() => {
    if (open) {
      setReason("");
      setNotes("");
      setMoveOutDate(todayIso());
      setDestinationRoomId("");
      setDestinationRooms(null);
      setError(null);
    }
  }, [open, occupant]);

  useEffect(() => {
    if (isTransfer && destinationRooms === null && room) {
      setIsLoadingRooms(true);
      listRooms()
        .then((rooms) =>
          setDestinationRooms(
            rooms.filter(
              (r) =>
                r.id !== room.id &&
                r.occupancy.display_status !== "inactive" &&
                r.occupancy.display_status !== "archived" &&
                r.occupancy.remaining_slots > 0
            )
          )
        )
        .catch(() => setError("Could not load available rooms to transfer into."))
        .finally(() => setIsLoadingRooms(false));
    }
  }, [isTransfer, destinationRooms, room]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!room || !occupant || !reason) return;
    if (reason === "Other" && !notes.trim()) {
      setError("Please describe the reason.");
      return;
    }
    if (isTransfer && !destinationRoomId) {
      setError("Please select a destination room.");
      return;
    }

    setIsProcessing(true);
    setError(null);
    try {
      if (isTransfer) {
        await transferClient(occupant.client_id, Number(destinationRoomId));
        onSuccess(`${occupant.name} was transferred to another room.`);
      } else {
        await checkoutClient(occupant.client_id, {
          roomId: room.id,
          reason,
          notes: reason === "Other" ? notes.trim() : undefined,
          moveOutDate,
        });
        onSuccess(`${occupant.name} was removed from Room ${room.room_number}.`);
      }
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(
        typeof detail === "string" ? detail : "Could not remove this occupant. Please try again."
      );
    } finally {
      setIsProcessing(false);
    }
  }

  if (!occupant || !room) return null;

  const canSubmit =
    reason !== "" &&
    !(reason === "Other" && !notes.trim()) &&
    !(isTransfer && !destinationRoomId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Remove Occupant"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isProcessing}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="remove-occupant-form"
            variant="danger"
            disabled={isProcessing || !canSubmit}
          >
            {isProcessing ? "Processing..." : isTransfer ? "Transfer Client" : "Remove Occupant"}
          </Button>
        </>
      }
    >
      <form id="remove-occupant-form" onSubmit={handleSubmit} className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <div>
            <dt className="text-slate-500">Client</dt>
            <dd className="text-slate-800">{occupant.name}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Room</dt>
            <dd className="text-slate-800">Room {room.room_number}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Move-In Date</dt>
            <dd className="text-slate-800">{formatDateOnly(occupant.move_in_date)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Rental Status</dt>
            <dd>
              <StatusBadge status={occupant.rental_status} />
            </dd>
          </div>
        </dl>

        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {occupant.name} will be removed from Room {room.room_number}. Their Client account,
          payment history, and billing records are never deleted by this action.
        </p>

        {occupant.outstanding_balance != null && occupant.outstanding_balance > 0 && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            This client has an outstanding balance of{" "}
            <strong>{formatCurrency(occupant.outstanding_balance)}</strong>. Removing them from
            the room does not clear this balance - it remains visible in Payment Management.
          </p>
        )}

        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Reason</span>
          <select
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="" disabled>
              Select a reason...
            </option>
            {REMOVAL_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        {reason === "Other" && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Describe Reason</span>
            <textarea
              required
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describe why this client is being removed"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        )}

        {isTransfer && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Destination Room</span>
            {isLoadingRooms && <p className="text-xs text-slate-500">Loading available rooms...</p>}
            {!isLoadingRooms && destinationRooms && (
              <select
                required
                value={destinationRoomId}
                onChange={(e) => setDestinationRoomId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  Select a room...
                </option>
                {destinationRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} — {r.type} ({r.occupancy.occupant_count}/{r.occupancy.capacity})
                  </option>
                ))}
              </select>
            )}
            {!isLoadingRooms && destinationRooms?.length === 0 && (
              <p className="text-xs text-slate-500">No other rooms currently have a free slot.</p>
            )}
          </label>
        )}

        {!isTransfer && reason !== "" && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Move-Out Date</span>
            <input
              type="date"
              value={moveOutDate}
              onChange={(e) => setMoveOutDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
