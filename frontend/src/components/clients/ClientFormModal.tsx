import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { PasswordInput } from "../PasswordInput";
import {
  createOrPromoteClient,
  updateClient,
  type ClientDetail,
} from "../../services/clientService";
import type { Room } from "../../services/roomService";

interface ClientFormState {
  email: string;
  name: string;
  username: string;
  password: string;
  phoneNumber: string;
  assignedRoomId: string;
  rentalStartDate: string;
  monthlyRent: string;
  initialBalance: string;
}

const EMPTY_FORM: ClientFormState = {
  email: "",
  name: "",
  username: "",
  password: "",
  phoneNumber: "",
  assignedRoomId: "",
  rentalStartDate: "",
  monthlyRent: "",
  initialBalance: "",
};

interface ClientFormModalProps {
  open: boolean;
  client: ClientDetail | null;
  rooms: Room[];
  onClose: () => void;
  onSaved: () => void;
}

export function ClientFormModal({ open, client, rooms, onClose, onSaved }: ClientFormModalProps) {
  const [form, setForm] = useState<ClientFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isEdit = client !== null;

  useEffect(() => {
    if (!open) return;
    if (client) {
      setForm({
        ...EMPTY_FORM,
        email: client.email,
        name: client.name,
        username: client.username ?? "",
        phoneNumber: client.profile?.phone_number ?? "",
        assignedRoomId: client.profile?.assigned_room_id
          ? String(client.profile.assigned_room_id)
          : "",
        rentalStartDate: client.profile?.rental_start_date ?? "",
        monthlyRent: client.profile?.monthly_rent != null ? String(client.profile.monthly_rent) : "",
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setError(null);
  }, [open, client]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      if (isEdit && client) {
        await updateClient(client.id, {
          name: form.name.trim() || undefined,
          phone_number: form.phoneNumber.trim() || undefined,
          assigned_room_id: form.assignedRoomId ? Number(form.assignedRoomId) : undefined,
          rental_start_date: form.rentalStartDate || undefined,
          monthly_rent: form.monthlyRent ? Number(form.monthlyRent) : undefined,
        });
      } else {
        await createOrPromoteClient({
          email: form.email.trim(),
          name: form.name.trim() || undefined,
          username: form.username.trim(),
          password: form.password,
          phone_number: form.phoneNumber.trim() || undefined,
          assigned_room_id: form.assignedRoomId ? Number(form.assignedRoomId) : undefined,
          rental_start_date: form.rentalStartDate || undefined,
          monthly_rent: form.monthlyRent ? Number(form.monthlyRent) : undefined,
          initial_balance: form.initialBalance ? Number(form.initialBalance) : undefined,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setError(detail ?? "Could not save this client. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Client" : "Add Client"}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" form="client-form" disabled={isSaving}>
            {isSaving ? "Saving..." : "Save Client"}
          </Button>
        </>
      }
    >
      <form id="client-form" onSubmit={handleSubmit} className="space-y-4">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Email</span>
          <input
            required
            type="email"
            autoFocus={!isEdit}
            disabled={isEdit}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="boarder@example.com"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Full Name</span>
          <input
            required
            autoFocus={isEdit}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Phone Number</span>
          <input
            value={form.phoneNumber}
            onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        {!isEdit && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">Username</span>
                <input
                  required
                  minLength={3}
                  autoComplete="off"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <PasswordInput
                label="Temporary Password"
                required
                minLength={8}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            <p className="text-xs text-slate-500">
              The client must change this password the first time they sign in.
            </p>
          </>
        )}

        <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Assigned Room</span>
            <select
              value={form.assignedRoomId}
              onChange={(e) => setForm({ ...form, assignedRoomId: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">None yet</option>
              {rooms.map((room) => {
                const isCurrentRoom = client?.profile?.assigned_room_id === room.id;
                const isFull = room.occupancy.display_status === "full" && !isCurrentRoom;
                return (
                  <option key={room.id} value={room.id} disabled={isFull}>
                    Room {room.room_number} — {room.type} ({room.occupancy.occupant_count}/
                    {room.occupancy.capacity}
                    {isFull ? " — Full" : ""})
                  </option>
                );
              })}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Rental Start Date</span>
            <input
              type="date"
              value={form.rentalStartDate}
              onChange={(e) => setForm({ ...form, rentalStartDate: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Monthly Rent (₱)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.monthlyRent}
              onChange={(e) => setForm({ ...form, monthlyRent: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          {!isEdit && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Initial Balance (₱)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.initialBalance}
                onChange={(e) => setForm({ ...form, initialBalance: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          )}
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
