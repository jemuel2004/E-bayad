import { isAxiosError } from "axios";
import { Archive, ArchiveRestore, DoorOpen, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "../../components/PageHeader";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { Pagination } from "../../components/Pagination";
import { ActionButton, MoreMenu, RowActions, type MenuEntry } from "../../components/ui/RowActions";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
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
import { useToast } from "../../context/ToastContext";
import { useRowEffects } from "../../hooks/useRowEffects";
import { TableSkeleton } from "../../components/ui/TableSkeleton";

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
  const toast = useToast();
  const rows = useRowEffects<number>();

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

  // Occupancy changes when a reservation is approved or a tenant moves out.
  useLiveRefresh(["rooms", "clients"], () => {
    loadRooms();
    loadSummary();
  });

  useEffect(() => {
    if (!successMessage) return;
    toast.success(successMessage);
    setSuccessMessage(null);
  }, [successMessage, toast]);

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
    setSuccessMessage(editingRoom ? `Room ${savedRoom.room_number} was updated.` : `Room ${savedRoom.room_number} was added.`);
    refreshAll();
    rows.flash(savedRoom.id);
  }

  function handleRoomDeleted() {
    const roomNumber = deletingRoom?.room_number;
    const id = deletingRoom?.id;
    setSuccessMessage(`Room ${roomNumber} was deleted successfully.`);
    void (id ? rows.leave(id) : Promise.resolve()).then(() => {
      refreshAll();
      rows.settle();
    });
  }

  function handleRoomArchived() {
    const roomNumber = deletingRoom?.room_number;
    if (deletingRoom) rows.flash(deletingRoom.id);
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
      rows.flash(archiveTarget.id);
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
      rows.flash(room.id);
    } catch {
      setError("Could not reactivate this room.");
    } finally {
      setProcessingRoomId(null);
    }
  }

  function renderActions(room: AdminRoom) {
    const isRowProcessing = processingRoomId === room.id;
    const entries: MenuEntry[] = [
      { label: "Edit room", icon: Pencil, disabled: isRowProcessing, onClick: () => openEditForm(room) },
      "divider",
      room.status === "archived"
        ? {
            label: "Reactivate room",
            icon: ArchiveRestore,
            disabled: isRowProcessing,
            onClick: () => handleReactivate(room),
          }
        : {
            label: "Archive room",
            icon: Archive,
            hint: "Hide it from the public site; nothing is deleted",
            disabled: isRowProcessing,
            onClick: () => {
              setArchiveError(null);
              setArchiveTarget(room);
            },
          },
      {
        label: "Delete room",
        icon: Trash2,
        danger: true,
        disabled: isRowProcessing,
        onClick: () => setDeletingRoom(room),
      },
    ];
    return (
      <RowActions>
        <ActionButton disabled={isRowProcessing} onClick={() => setOccupantsRoomId(room.id)}>
          Occupants
        </ActionButton>
        <MoreMenu entries={entries} ariaLabel={`More actions for Room ${room.room_number}`} />
      </RowActions>
    );
  }

  return (
    <FadeIn>
    <div>
      <PageHeader
        icon={DoorOpen}
        title="Rooms"
        description="Listings, photos, prices and who lives where."
        actions={<Button onClick={openCreateForm}>Add Room</Button>}
      />

      {/* One summary instead of seven cards: room counts live on the filter chips below. */}
      {summary && (
        <Card className="mb-5 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-8">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium text-slate-500">Beds taken</p>
              <p className="text-sm font-semibold text-slate-700">
                {summary.total_capacity ? Math.round((summary.current_occupants / summary.total_capacity) * 100) : 0}%
              </p>
            </div>
            <p className="mt-1 font-display text-2xl font-bold text-ink">
              {summary.current_occupants}
              <span className="text-base font-semibold text-slate-400"> / {summary.total_capacity}</span>
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 transition-[width] duration-700 ease-out"
                style={{ width: `${summary.total_capacity ? Math.min(100, (summary.current_occupants / summary.total_capacity) * 100) : 0}%` }}
              />
            </div>
          </div>
          <div className="flex gap-6 sm:border-l sm:border-slate-100 sm:pl-8">
            <div>
              <p className="text-sm font-medium text-slate-500">Open slots</p>
              <p className={`mt-1 font-display text-2xl font-bold ${summary.remaining_slots ? "text-emerald-700" : "text-ink"}`}>{summary.remaining_slots}</p>
            </div>
            <div>
              <p className="text-sm font-medium text-slate-500">Rooms</p>
              <p className="mt-1 font-display text-2xl font-bold text-ink">{summary.total_rooms}</p>
            </div>
          </div>
        </Card>
      )}

      <Card className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => {
            const count = summary
              ? {
                  all: summary.total_rooms,
                  available: summary.available_rooms,
                  partially_occupied: summary.partially_occupied_rooms,
                  full: summary.full_rooms,
                  reserved: summary.reserved_rooms,
                  inactive: summary.inactive_rooms,
                  archived: summary.archived_rooms,
                }[f.value]
              : undefined;
            return (
            <button
              key={f.value}
              type="button"
              onClick={() => {
                setStatusFilter(f.value);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                statusFilter === f.value
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
              {count !== undefined && count > 0 && (
                <span
                  className={`min-w-5 rounded-full px-1.5 text-xs font-bold leading-5 ${
                    statusFilter === f.value ? "bg-white/25 text-white" : "bg-white text-slate-700"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
            );
          })}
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

      {!error && rooms === null && <TableSkeleton label="Loading rooms…" />}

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
                {rooms.map((room, index) => (
                  <tr key={room.id} className={`transition-colors hover:bg-slate-50 ${rows.rowProps(room.id, index).className}`} style={rows.rowProps(room.id, index).style}>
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
                      {renderActions(room)}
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
