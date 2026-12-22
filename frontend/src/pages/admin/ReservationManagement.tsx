import { isAxiosError } from "axios";
import { Archive, CalendarCheck, Eye, Image, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "../../components/PageHeader";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { ImagePreviewModal } from "../../components/ImagePreviewModal";
import { Pagination } from "../../components/Pagination";
import { DeleteReservationModal } from "../../components/reservations/DeleteReservationModal";
import { ReviewReservationModal, type ReviewMode } from "../../components/reservations/ReviewReservationModal";
import { ReservationDetailModal } from "../../components/reservations/ReservationDetailModal";
import { StatusBadge } from "../../components/StatusBadge";
import { ActionButton, MoreMenu, RowActions, type MenuEntry } from "../../components/ui/RowActions";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { formatDateOnly } from "../../utils/money";
import {
  archiveReservation,
  getProofImagePath,
  listAdminReservations,
  reactivateReservation,
  type AdminReservation,
  type ReservationStatus,
} from "../../services/reservationService";
import { useToast } from "../../context/ToastContext";
import { useRowEffects } from "../../hooks/useRowEffects";
import { TableSkeleton } from "../../components/ui/TableSkeleton";

const PAGE_SIZE = 10;

type TabFilter = ReservationStatus | "all" | "archived";

const STATUS_FILTERS: { label: string; value: TabFilter }[] = [
  { label: "All", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Approved", value: "approved" },
  { label: "Rejected", value: "rejected" },
  { label: "Cancelled", value: "cancelled" },
  { label: "Archived", value: "archived" },
];

function formatCurrency(value: string): string {
  return `₱${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function ReservationManagement() {
  const [reservations, setReservations] = useState<AdminReservation[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const toast = useToast();
  const rows = useRowEffects<number>();

  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";
  const initialStatus = searchParams.get("status") as TabFilter | null;

  const [statusFilter, setStatusFilter] = useState<TabFilter>(
    initialStatus && STATUS_FILTERS.some((f) => f.value === initialStatus) ? initialStatus : "all",
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);

  const [detailTarget, setDetailTarget] = useState<AdminReservation | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{ reservation: AdminReservation; mode: ReviewMode } | null>(null);
  const [previewTarget, setPreviewTarget] = useState<AdminReservation | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminReservation | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminReservation | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<AdminReservation | null>(null);

  const [processingId, setProcessingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function load() {
    setError(false);
    listAdminReservations({
      page,
      pageSize: PAGE_SIZE,
      status: statusFilter === "all" || statusFilter === "archived" ? undefined : statusFilter,
      archived: statusFilter === "archived",
      search,
      dateFrom,
      dateTo,
    })
      .then((result) => {
        setReservations(result.items);
        setTotalPages(result.total_pages || 1);
      })
      .catch(() => setError(true));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter, dateFrom, dateTo, search]);

  // Another admin approved/declined something, or a visitor sent a proof.
  useLiveRefresh(["reservations"], load);

  useEffect(() => {
    if (!successMessage) return;
    toast.success(successMessage);
    setSuccessMessage(null);
  }, [successMessage, toast]);

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput);
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setProcessingId(archiveTarget.id);
    setActionError(null);
    try {
      await archiveReservation(archiveTarget.id);
      setSuccessMessage(`Reservation for ${archiveTarget.user.name} was archived.`);
      const id = archiveTarget.id;
      setArchiveTarget(null);
      await rows.leave(id);
      load();
      rows.settle();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not archive this reservation.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmReactivate() {
    if (!reactivateTarget) return;
    setProcessingId(reactivateTarget.id);
    setActionError(null);
    try {
      await reactivateReservation(reactivateTarget.id);
      setSuccessMessage(`Reservation for ${reactivateTarget.user.name} was restored from the archive.`);
      const id = reactivateTarget.id;
      setReactivateTarget(null);
      if (statusFilter === "archived") await rows.leave(id);
      load();
      rows.settle();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not reactivate this reservation.");
    } finally {
      setProcessingId(null);
    }
  }

  function renderDownPayment(reservation: AdminReservation) {
    const payment = reservation.down_payment;
    if (!payment) return <StatusBadge status="no_proof" />;
    const differs = payment.recorded_amount && Number(payment.recorded_amount) !== Number(payment.amount);
    return (
      <div className="space-y-1">
        <p className="whitespace-nowrap font-semibold text-slate-800">
          {formatCurrency(payment.recorded_amount ?? payment.amount)}
        </p>
        {differs && (
          <p className="whitespace-nowrap text-xs text-slate-500">Visitor sent {formatCurrency(payment.amount)}</p>
        )}
        <StatusBadge status={payment.status} />
      </div>
    );
  }

  function renderActions(reservation: AdminReservation) {
    const isRowProcessing = processingId === reservation.id;
    const payment = reservation.down_payment;
    const isPending = reservation.status === "pending";
    const hasProofToReview = isPending && (payment?.status === "submitted" || payment?.status === "verified");
    // Client-side mirror of can_delete_reservation's core rule - the
    // backend re-checks when the delete dialog opens and on the delete call.
    const mightBeDeletable = reservation.status !== "approved" && payment?.status !== "verified";

    const entries: MenuEntry[] = [
      { label: "View details", icon: Eye, onClick: () => setDetailTarget(reservation) },
    ];
    if (payment) {
      entries.push({ label: "View payment receipt", icon: Image, onClick: () => setPreviewTarget(reservation) });
    }
    if (isPending) {
      entries.push("divider", {
        label: "Decline reservation",
        icon: X,
        danger: true,
        onClick: () => setReviewTarget({ reservation, mode: "decline" }),
      });
    }
    if (reservation.is_archived) {
      entries.push("divider", {
        label: "Restore from archive",
        icon: RotateCcw,
        onClick: () => {
          setActionError(null);
          setReactivateTarget(reservation);
        },
      });
    } else if (!isPending) {
      entries.push("divider", {
        label: "Archive",
        icon: Archive,
        hint: "Hide it from the list; nothing is deleted",
        onClick: () => {
          setActionError(null);
          setArchiveTarget(reservation);
        },
      });
    }
    if (mightBeDeletable) {
      entries.push({
        label: "Delete permanently",
        icon: Trash2,
        danger: true,
        onClick: () => {
          setActionError(null);
          setDeleteTarget(reservation);
        },
      });
    }

    return (
      <RowActions>
        {hasProofToReview ? (
          <ActionButton
            variant="primary"
            disabled={isRowProcessing}
            onClick={() => setReviewTarget({ reservation, mode: "review" })}
          >
            Review
          </ActionButton>
        ) : (
          <ActionButton disabled={isRowProcessing} onClick={() => setDetailTarget(reservation)}>
            View
          </ActionButton>
        )}
        <MoreMenu entries={entries} ariaLabel={`More actions for ${reservation.user.name}'s reservation`} />
      </RowActions>
    );
  }

  return (
    <FadeIn>
    <div>
      <PageHeader
        icon={CalendarCheck}
        title="Reservations"
        description="Review requests, check reservation fees, then approve or decline."
      />


      <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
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

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
            />
          </label>

          <form onSubmit={handleSearchSubmit} className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by visitor name, email, room, or reference"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-72 sm:flex-none"
            />
            <button
              type="submit"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              Search
            </button>
          </form>
        </div>
      </div>

      {error && (
        <EmptyState title="Unable to load reservations" description="Please try again shortly." />
      )}

      {!error && reservations === null && <TableSkeleton label="Loading reservations…" />}

      {!error && reservations !== null && reservations.length === 0 && (
        <EmptyState
          title="No reservation requests"
          description="Requests submitted by website visitors will appear here."
        />
      )}

      {!error && reservations !== null && reservations.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {/* Phones: one card per reservation, actions always in reach. */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {reservations.map((reservation, index) => (
              <li key={reservation.id} className={`space-y-3 px-4 py-4 ${rows.rowProps(reservation.id, index).className}`} style={rows.rowProps(reservation.id, index).style}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{reservation.user.name}</p>
                    <p className="truncate text-sm text-slate-500">{reservation.user.email}</p>
                  </div>
                  <StatusBadge status={reservation.status} />
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <dt className="text-slate-500">Room</dt>
                    <dd className="font-medium text-slate-800">
                      {reservation.room ? `Room ${reservation.room.room_number}` : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Move-in</dt>
                    <dd className="font-medium text-slate-800">{formatDateOnly(reservation.move_in_date)}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="mb-1 text-slate-500">Down payment</dt>
                    <dd>{renderDownPayment(reservation)}</dd>
                  </div>
                </dl>
                {renderActions(reservation)}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Visitor</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Room</th>
                  <th className="hidden px-4 py-3 md:table-cell">Reservation Date</th>
                  <th className="hidden px-4 py-3 md:table-cell">Move-In Date</th>
                  <th className="px-4 py-3">Down Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reservations.map((reservation, index) => (
                  <tr key={reservation.id} className={`transition-colors hover:bg-slate-50 ${rows.rowProps(reservation.id, index).className}`} style={rows.rowProps(reservation.id, index).style}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{reservation.user.name}</div>
                      <div className="text-xs text-slate-500">{reservation.user.email}</div>
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-slate-600 sm:table-cell">
                      {reservation.room ? `Room ${reservation.room.room_number}` : "—"}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-slate-600 md:table-cell">
                      {new Date(reservation.created_at).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-3 text-slate-600 md:table-cell">
                      {formatDateOnly(reservation.move_in_date)}
                    </td>
                    <td className="px-4 py-3">
                      {renderDownPayment(reservation)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={reservation.status} />
                    </td>
                    <td className="px-4 py-3">{renderActions(reservation)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      <ReservationDetailModal
        open={detailTarget !== null}
        reservation={detailTarget}
        onClose={() => setDetailTarget(null)}
      />

      <ImagePreviewModal
        open={previewTarget !== null}
        onClose={() => setPreviewTarget(null)}
        imagePath={previewTarget ? getProofImagePath(previewTarget.id) : null}
        title={previewTarget ? `Payment Proof — ${previewTarget.user.name}` : undefined}
      />

      <ReviewReservationModal
        reservation={reviewTarget?.reservation ?? null}
        initialMode={reviewTarget?.mode ?? "review"}
        onClose={() => setReviewTarget(null)}
        onDone={(message) => {
          const id = reviewTarget?.reservation.id;
          setSuccessMessage(message);
          load();
          if (id) rows.flash(id);
        }}
      />

      <DeleteReservationModal
        open={deleteTarget !== null}
        reservation={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => {
          const id = deleteTarget?.id;
          setSuccessMessage(`Reservation for ${deleteTarget?.user.name} was deleted.`);
          void (id ? rows.leave(id) : Promise.resolve()).then(() => {
            load();
            rows.settle();
          });
        }}
        onArchived={() => {
          setSuccessMessage(`Reservation for ${deleteTarget?.user.name} was archived.`);
          load();
        }}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive Reservation"
        message={
          archiveTarget
            ? `Archive ${archiveTarget.user.name}'s ${archiveTarget.status} reservation? It will be hidden from the default list while its visitor information, payment records, and review history are preserved. You can reactivate it anytime from the Archived filter.`
            : ""
        }
        errorMessage={actionError}
        confirmLabel="Archive"
        isConfirming={processingId === archiveTarget?.id}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmDialog
        open={reactivateTarget !== null}
        title="Reactivate Reservation"
        message={
          reactivateTarget
            ? `Restore ${reactivateTarget.user.name}'s reservation from the archive back into the default list?`
            : ""
        }
        errorMessage={actionError}
        confirmLabel="Reactivate"
        isConfirming={processingId === reactivateTarget?.id}
        onConfirm={handleConfirmReactivate}
        onCancel={() => setReactivateTarget(null)}
      />
    </div>
    </FadeIn>
  );
}
