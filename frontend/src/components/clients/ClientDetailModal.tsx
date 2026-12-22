import { Modal } from "../Modal";
import { StatusBadge } from "../StatusBadge";
import type { ClientDetail } from "../../services/clientService";
import type { Room } from "../../services/roomService";
import { formatDateOnly } from "../../utils/money";

interface ClientDetailModalProps {
  open: boolean;
  client: ClientDetail | null;
  room: Room | null;
  onClose: () => void;
}

function formatCurrency(value: number): string {
  return `₱${value.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function ClientDetailModal({ open, client, room, onClose }: ClientDetailModalProps) {
  if (!client) return null;

  return (
    <Modal open={open} onClose={onClose} title="Client Details">
      <dl className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <dt className="font-medium text-slate-500">Status</dt>
          <dd>
            <StatusBadge status={client.status} />
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Full Name</dt>
          <dd className="mt-0.5 text-slate-800">{client.name}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Email</dt>
          <dd className="mt-0.5 text-slate-800">{client.email}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Username</dt>
          <dd className="mt-0.5 text-slate-800">{client.username ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Phone Number</dt>
          <dd className="mt-0.5 text-slate-800">{client.profile?.phone_number ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Assigned Room</dt>
          <dd className="mt-0.5 text-slate-800">
            {room ? `Room ${room.room_number} — ${room.type}` : "—"}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Rental Start Date</dt>
          <dd className="mt-0.5 text-slate-800">{formatDateOnly(client.profile?.rental_start_date)}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Monthly Rent</dt>
          <dd className="mt-0.5 text-slate-800">
            {client.profile?.monthly_rent != null
              ? formatCurrency(client.profile.monthly_rent)
              : "—"}
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
