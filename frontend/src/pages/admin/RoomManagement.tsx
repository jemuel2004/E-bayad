import { isAxiosError } from "axios";
import { Archive, ArchiveRestore, Eye, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { InlineActionBar, type RowAction } from "../../components/InlineActionBar";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { Pagination } from "../../components/Pagination";
import { DeleteRoomModal } from "../../components/rooms/DeleteRoomModal";
import { OccupancyBar } from "../../components/rooms/OccupancyBar";
import { RoomFormModal } from "../../components/rooms/RoomFormModal";
import { RoomOccupantsModal } from "../../components/rooms/RoomOccupantsModal";
import { RoomPhoto } from "../../components/rooms/RoomPhoto";
import { StatusBadge } from "../../components/StatusBadge";
import {
  archiveRoom,
  createRoom,
  getOccupancySummary,
  listAdminRooms,
  reactivateRoom,
  updateRoom,
  type AdminRoom,
  type OccupancySummaryCards,
  type RoomDisplayStatus,
  type RoomFormData,
} from "../../services/roomService";

const PAGE_SIZE = 10;

const STATUS_FILTERS: { label: string; value: RoomDisplayStatus | "all" }[] = [
  { label: "All Rooms", value: "all" },
  { label: "Available", value: "available" },
  { label: "Partially Occupied", value: "partially_occupied" },
  { label: "Full", value: "full" },
  { label: "Reserved", value: "reserved" },
  { label: "Inactive", value: "inactive" },
  { label: "Archived", value: "archived" },
];

export function RoomManagement() {
  const [rooms, setRooms] = useState<AdminRoom[] | null>(null);
  const [summary, setSummary] = useState<OccupancySummaryCards | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<RoomDisplayStatus | "all">("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<AdminRoom | null>(null);
  const [deletingRoom, setDeletingRoom] = useState<AdminRoom | null>(null);
  const [occupantsRoomId, setOccupantsRoomId] = useState<number | null>(null);

  const [archiveTarget, setArchiveTarget] = useState<AdminRoom | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [processingRoomId, setProcessingRoomId] = useState<number | null>(null);

  function loadRooms() {
    setError(null);
    listAdminRooms({
      page,
      page_size: PAGE_SIZE,
      status: statusFilter === "all" ? undefined : statusFilter,
      search: search || undefined,
    })
      .then((result) => {
        setRooms(result.items);
        setTotalPages(result.total_pages || 1);
      })
      .catch(() => setError("Unable to load rooms."));
  }

  function loadSummary() {
    getOccupancySummary().then(setSummary).catch(() => undefined);
  }

  useEffect(() => {
    loadRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter, search]);

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  function refreshAll() {
    loadRooms();
    loadSummary();
  }

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput);
  }

  function openCreateForm() {
    setEditingRoom(null);
    setFormOpen(true);
  }

  function openEditForm(room: AdminRoom) {
    setEditingRoom(room);
    setFormOpen(true);
  }

  async function handleSubmit(data: RoomFormData): Promise<AdminRoom> {
    return editingRoom ? await updateRoom(editingRoom.id, data) : await createRoom(data);
  }

  // Fired by RoomFormModal once the room AND any selected images have
  // finished saving - not right after the room record itself is created,
  // so the table never refreshes with an image-less room mid-upload.
  function handleSaved(savedRoom: AdminRoom) {
    setRooms((prev) =>
      prev ? prev.map((r) => (r.id === savedRoom.id ? savedRoom : r)) : prev
    );
    refreshAll();
  }

  function handleRoomDeleted() {
    const roomNumber = deletingRoom?.room_number;
    refreshAll();
    setSuccessMessage(`Room ${roomNumber} was deleted successfully.`);
  }

  function handleRoomArchived() {
    const roomNumber = deletingRoom?.room_number;
    refreshAll();
    setSuccessMessage(`Room ${roomNumber} was archived and hidden from public availability.`);
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setIsArchiving(true);
    setArchiveError(null);
    try {
      await archiveRoom(archiveTarget.id);
      setSuccessMessage(`Room ${archiveTarget.room_number} was archived and hidden from public availability.`);
      setArchiveTarget(null);
      refreshAll();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setArchiveError(typeof detail === "string" ? detail : "Could not archive this room.");
    } finally {
      setIsArchiving(false);
    }
  }

  async function handleReactivate(room: AdminRoom) {
    setProcessingRoomId(room.id);
    try {
      await reactivateRoom(room.id);
      setSuccessMessage(`Room ${room.room_number} is available again.`);
      refreshAll();
    } catch {
      setError("Could not reactivate this room.");
    } finally {
      setProcessingRoomId(null);
    }
  }

  function actionsFor(room: AdminRoom): RowAction[] {
    const isRowProcessing = processingRoomId === room.id;
    const actions: RowAction[] = [
      {
        label: "View Occupants",
        icon: Eye,
        disabled: isRowProcessing,
        onClick: () => setOccupantsRoomId(room.id),
      },
      { label: "Edit Room", icon: Pencil, disabled: isRowProcessing, onClick: () => openEditForm(room) },
    ];
    if (room.status === "archived") {
      actions.push({
        label: "Reactivate Room",
        icon: ArchiveRestore,
        disabled: isRowProcessing,
        onClick: () => handleReactivate(room),
      });
    } else {
      actions.push({
        label: "Archive Room",
        icon: Archive,
        variant: "warning",
        disabled: isRowProcessing,
        onClick: () => {
          setArchiveError(null);
          setArchiveTarget(room);
        },
      });
    }
    actions.push({
      label: "Delete Room",
      icon: Trash2,
      variant: "danger",
      disabled: isRowProcessing,
      onClick: () => setDeletingRoom(room),
    });
    return actions;
  }

  return (
    <FadeIn>
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Room Management</h1>
        <Button onClick={openCreateForm}>Add Room</Button>
      </div>

      {summary && (
        <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Total Rooms</p>
            <p className="mt-1 text-lg font-semibold text-slate-800">{summary.total_rooms}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Available</p>
            <p className="mt-1 text-lg font-semibold text-emerald-700">{summary.available_rooms}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Partially Occupied</p>
            <p className="mt-1 text-lg font-semibold text-sky-700">{summary.partially_occupied_rooms}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Full</p>
            <p className="mt-1 text-lg font-semibold text-red-700">{summary.full_rooms}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Total Capacity</p>
            <p className="mt-1 text-lg font-semibold text-slate-800">{summary.total_capacity}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Current Occupants</p>
            <p className="mt-1 text-lg font-semibold text-slate-800">{summary.current_occupants}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Remaining Slots</p>
            <p className="mt-1 text-lg font-semibold text-slate-800">{summary.remaining_slots}</p>
          </Card>
        </div>
      )}

      <Card className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => {
                setStatusFilter(f.value);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                statusFilter === f.value
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by room number, type, or occupant name"
            className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            Search
          </button>
        </form>
      </Card>

      {error && (
        <EmptyState title="Unable to load rooms" description="Please try again shortly." />
      )}

      {!error && rooms === null && <LoadingSpinner label="Loading rooms..." />}

      {!error && rooms !== null && rooms.length === 0 && (
        <EmptyState
          title="No rooms yet"
          description="Add your first room to start accepting reservations."
          action={<Button onClick={openCreateForm}>Add Room</Button>}
        />
      )}

      {!error && rooms !== null && rooms.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-16 px-4 py-3"></th>
                  <th className="px-4 py-3">Room #</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Type</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Occupancy</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rooms.map((room) => (
                  <tr key={room.id} className="transition-colors hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <RoomPhoto room={room} className="h-12 w-12 rounded-lg border border-slate-200" />
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{room.room_number}</td>
                    <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">{room.type}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      ₱{Number(room.price).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <OccupancyBar occupancy={room.occupancy} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={room.occupancy.display_status} />
                    </td>
                    <td className="px-4 py-3">
                      <InlineActionBar
                        ariaLabel={`Actions for Room ${room.room_number}`}
                        actions={actionsFor(room)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      <RoomFormModal
        open={formOpen}
        room={editingRoom}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
        onSaved={handleSaved}
      />

      <DeleteRoomModal
        open={deletingRoom !== null}
        room={deletingRoom}
        onClose={() => setDeletingRoom(null)}
        onDeleted={handleRoomDeleted}
        onArchived={handleRoomArchived}
      />

      <RoomOccupantsModal
        open={occupantsRoomId !== null}
        roomId={occupantsRoomId}
        onClose={() => setOccupantsRoomId(null)}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive Room"
        message={`Archive Room ${archiveTarget?.room_number}? It will be hidden from public availability and cannot accept new reservations, but all of its history is kept. You can reactivate it anytime.`}
        errorMessage={archiveError}
        confirmLabel="Archive"
        isConfirming={isArchiving}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
    </FadeIn>
  );
}
