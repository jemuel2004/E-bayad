import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ActionButton, RowActions } from "../ui/RowActions";
import { LoadingSpinner } from "../LoadingSpinner";
import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import { OccupancyBar } from "./OccupancyBar";
import { RemoveOccupantModal } from "./RemoveOccupantModal";
import {
  getRoomOccupants,
  type RoomOccupant,
  type RoomOccupantsResponse,
} from "../../services/roomService";
import { useToast } from "../../context/ToastContext";
import { formatDateOnly } from "../../utils/money";

interface RoomOccupantsModalProps {
  open: boolean;
  roomId: number | null;
  onClose: () => void;
}

function formatCurrency(value: number): string {
  return `₱${value.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function RoomOccupantsModal({ open, roomId, onClose }: RoomOccupantsModalProps) {
  const navigate = useNavigate();
  const [data, setData] = useState<RoomOccupantsResponse | null>(null);
  const [error, setError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const toast = useToast();
  useEffect(() => {
    if (!successMessage) return;
    toast.success(successMessage);
    setSuccessMessage(null);
  }, [successMessage, toast]);
  const [removeTarget, setRemoveTarget] = useState<RoomOccupant | null>(null);

  function load() {
    if (roomId === null) return;
    setError(false);
    getRoomOccupants(roomId)
      .then(setData)
      .catch(() => setError(true));
  }

  useEffect(() => {
    if (open && roomId !== null) {
      setData(null);
      setError(false);
      setSuccessMessage(null);
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, roomId]);

  return (
    <Modal open={open} onClose={onClose} title="Room Occupants" size="lg">
      {error && <p className="text-sm text-red-600">Unable to load this room's occupants.</p>}

      {!error && !data && <LoadingSpinner label="Loading occupants..." />}

      {!error && data && (
        <div className="space-y-5">

          <div className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-slate-500">Room</p>
              <p className="font-medium text-slate-800">
                {data.room.room_number} — {data.room.type}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Monthly Price</p>
              <p className="font-medium text-slate-800">{formatCurrency(data.room.price)}</p>
            </div>
            <div>
              <p className="text-slate-500">Status</p>
              <StatusBadge status={data.occupancy.display_status} />
            </div>
            <div>
              <p className="text-slate-500">Occupancy</p>
              <OccupancyBar occupancy={data.occupancy} />
            </div>
          </div>

          {data.occupants.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
              No active occupants in this room right now.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Client</th>
                    <th className="px-3 py-2">Move-In</th>
                    <th className="px-3 py-2">Rental Status</th>
                    <th className="px-3 py-2">Payment</th>
                    <th className="px-3 py-2 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.occupants.map((occupant) => (
                    <tr key={occupant.client_id}>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <p className="font-medium text-slate-800">{occupant.name}</p>
                          {occupant.possible_duplicate && (
                            <span
                              title="Another occupant in this room shares this same name - possible duplicate Client account."
                              aria-label="Possible duplicate Client account"
                              className="text-amber-500"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {occupant.username ?? occupant.email}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-slate-600">
                        {formatDateOnly(occupant.move_in_date)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={occupant.rental_status} />
                      </td>
                      <td className="px-3 py-2">
                        {occupant.payment_status ? (
                          <div>
                            <StatusBadge status={occupant.payment_status} />
                            {occupant.outstanding_balance != null && occupant.outstanding_balance > 0 && (
                              <p className="mt-0.5 text-xs text-red-600">
                                {formatCurrency(occupant.outstanding_balance)} due
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <RowActions>
                          <ActionButton
                            onClick={() => {
                              onClose();
                              navigate(`/admin/clients?search=${encodeURIComponent(occupant.name)}`);
                            }}
                          >
                            Profile
                          </ActionButton>
                          <ActionButton
                            variant="danger"
                            onClick={() => {
                              setSuccessMessage(null);
                              setRemoveTarget(occupant);
                            }}
                          >
                            Move out
                          </ActionButton>
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <RemoveOccupantModal
        open={removeTarget !== null}
        room={data ? { id: data.room.id, room_number: data.room.room_number } : null}
        occupant={removeTarget}
        onClose={() => setRemoveTarget(null)}
        onSuccess={(message) => {
          setSuccessMessage(message);
          load();
        }}
      />
    </Modal>
  );
}
