import { isAxiosError } from "axios";
import { Archive, Check, Eye, Image, RotateCcw, ShieldCheck, ShieldX, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { ImagePreviewModal } from "../../components/ImagePreviewModal";
import { InlineActionBar, type RowAction } from "../../components/InlineActionBar";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { Button } from "../../components/Button";
import { DeleteReservationModal } from "../../components/reservations/DeleteReservationModal";
import { ReservationDetailModal } from "../../components/reservations/ReservationDetailModal";
import { StatusBadge } from "../../components/StatusBadge";
import {
  approveReservation,
  archiveReservation,
  getProofImagePath,
  listAdminReservations,
  reactivateReservation,
  rejectPaymentProof,
  rejectReservation,
  verifyPaymentProof,
  type AdminReservation,
  type ReservationStatus,
} from "../../services/reservationService";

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

  const [searchParams] = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";

  const [statusFilter, setStatusFilter] = useState<TabFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);

  const [detailTarget, setDetailTarget] = useState<AdminReservation | null>(null);
  const [approveTarget, setApproveTarget] = useState<AdminReservation | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminReservation | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [previewTarget, setPreviewTarget] = useState<AdminReservation | null>(null);
  const [verifyProofTarget, setVerifyProofTarget] = useState<AdminReservation | null>(null);
  const [rejectProofTarget, setRejectProofTarget] = useState<AdminReservation | null>(null);
  const [rejectProofReason, setRejectProofReason] = useState("");
  const [rejectProofCustomReason, setRejectProofCustomReason] = useState("");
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

  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(null), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput);
  }

  async function handleConfirmApprove() {
    if (!approveTarget) return;
    setProcessingId(approveTarget.id);
    setActionError(null);
    try {
      await approveReservation(approveTarget.id);
      setSuccessMessage(`Reservation for ${approveTarget.user.name} was approved.`);
      setApproveTarget(null);
      load();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not approve this reservation.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmReject(event: React.FormEvent) {
    event.preventDefault();
    if (!rejectTarget) return;
    setProcessingId(rejectTarget.id);
    setActionError(null);
    try {
      await rejectReservation(rejectTarget.id, rejectReason.trim());
      setSuccessMessage(`Reservation for ${rejectTarget.user.name} was rejected.`);
      setRejectTarget(null);
      setRejectReason("");
      load();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not reject this reservation.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmVerifyProof() {
    if (!verifyProofTarget) return;
    setProcessingId(verifyProofTarget.id);
    setActionError(null);
    try {
      await verifyPaymentProof(verifyProofTarget.id);
      setSuccessMessage(`Payment proof for ${verifyProofTarget.user.name} was verified.`);
      setVerifyProofTarget(null);
      load();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not verify this payment proof.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmRejectProof(event: React.FormEvent) {
    event.preventDefault();
    if (!rejectProofTarget) return;
    setProcessingId(rejectProofTarget.id);
    setActionError(null);
    const reason = rejectProofReason === "Other" ? rejectProofCustomReason.trim() : rejectProofReason;
    try {
      await rejectPaymentProof(rejectProofTarget.id, reason);
      setSuccessMessage(`Payment proof for ${rejectProofTarget.user.name} was rejected.`);
      setRejectProofTarget(null);
      setRejectProofReason("");
      setRejectProofCustomReason("");
      load();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not reject this payment proof.");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setProcessingId(archiveTarget.id);
    setActionError(null);
    try {
      await archiveReservation(archiveTarget.id);
      setSuccessMessage(`Reservation for ${archiveTarget.user.name} was archived.`);
      setArchiveTarget(null);
      load();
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
      setReactivateTarget(null);
      load();
    } catch (err) {
      const detail = isAxiosError(err) && err.response ? err.response.data?.detail : undefined;
      setActionError(detail ?? "Could not reactivate this reservation.");
    } finally {
      setProcessingId(null);
    }
  }

  function actionsFor(reservation: AdminReservation): RowAction[] {
    const isRowProcessing = processingId === reservation.id;
    const payment = reservation.down_payment;
    const isPending = reservation.status === "pending";
    const canApprove = isPending && payment?.status === "verified";
    const canReviewProof = isPending && payment?.status === "submitted";
    // Client-side mirror of can_delete_reservation's core rule, used only
    // to decide whether the Delete icon is worth showing at all - the
    // backend re-verifies (and is the only thing that can actually block
    // it) the moment the modal opens and again on the real delete call.
    const mightBeDeletable = reservation.status !== "approved" && payment?.status !== "verified";
    const canArchive = !isPending && !reservation.is_archived;

    const actions: RowAction[] = [
      { label: "View Details", icon: Eye, disabled: isRowProcessing, onClick: () => setDetailTarget(reservation) },
    ];

    if (payment) {
      actions.push({
        label: "View Proof",
        icon: Image,
        disabled: isRowProcessing,
        onClick: () => setPreviewTarget(reservation),
      });
    }

    if (isPending) {
      actions.push(
        {
          label: "Verify Payment",
          icon: ShieldCheck,
          disabled: isRowProcessing || !canReviewProof,
          disabledReason: canReviewProof
            ? undefined
            : "Only a submitted proof awaiting review can be verified.",
          onClick: () => {
            setActionError(null);
            setVerifyProofTarget(reservation);
          },
        },
        {
          label: "Reject Proof",
          icon: ShieldX,
          variant: "warning",
          disabled: isRowProcessing || !canReviewProof,
          disabledReason: canReviewProof
            ? undefined
            : "Only a submitted proof awaiting review can be rejected.",
          onClick: () => {
            setActionError(null);
            setRejectProofReason("");
            setRejectProofTarget(reservation);
          },
        },
        {
          label: "Approve",
          icon: Check,
          disabled: isRowProcessing || !canApprove,
          disabledReason: canApprove
            ? undefined
            : "Verify the payment proof before approving this reservation.",
          onClick: () => {
            setActionError(null);
            setApproveTarget(reservation);
          },
        },
        {
          label: "Reject",
          icon: X,
          variant: "danger",
          disabled: isRowProcessing,
          onClick: () => {
            setActionError(null);
            setRejectReason("");
            setRejectTarget(reservation);
          },
        }
      );
    }

    if (reservation.is_archived) {
      actions.push({
        label: "Reactivate",
        icon: RotateCcw,
        disabled: isRowProcessing,
        onClick: () => {
          setActionError(null);
          setReactivateTarget(reservation);
        },
      });
    } else if (canArchive) {
      actions.push({
        label: "Archive",
        icon: Archive,
        disabled: isRowProcessing,
        onClick: () => {
          setActionError(null);
          setArchiveTarget(reservation);
        },
      });
    }

    if (mightBeDeletable) {
      actions.push({
        label: "Delete",
        icon: Trash2,
        variant: "danger",
        disabled: isRowProcessing,
        onClick: () => {
          setActionError(null);
          setDeleteTarget(reservation);
        },
      });
    }

    return actions;
  }

  return (
    <FadeIn>
    <div>
      <h1 className="mb-6 text-2xl font-bold text-slate-900">Reservation Management</h1>

      {successMessage && (
        <div className="mb-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {successMessage}
        </div>
      )}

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

          <form onSubmit={handleSearchSubmit} className="ml-auto flex gap-2">
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by visitor name, email, room, or reference"
              className="w-72 max-w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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

      {!error && reservations === null && <LoadingSpinner label="Loading reservations..." />}

      {!error && reservations !== null && reservations.length === 0 && (
        <EmptyState
          title="No reservation requests"
          description="Requests submitted by website visitors will appear here."
        />
      )}

      {!error && reservations !== null && reservations.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Visitor</th>
                  <th className="hidden px-4 py-3 sm:table-cell">Room</th>
                  <th className="hidden px-4 py-3 md:table-cell">Reservation Date</th>
                  <th className="hidden px-4 py-3 md:table-cell">Move-In Date</th>
                  <th className="px-4 py-3">Down Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reservations.map((reservation) => (
                  <tr key={reservation.id} className="transition-colors hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{reservation.user.name}</div>
                      <div className="text-xs text-slate-500">{reservation.user.email}</div>
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 sm:table-cell">
                      {reservation.room ? `Room ${reservation.room.room_number}` : "—"}
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
                      {new Date(reservation.created_at).toLocaleDateString()}
                    </td>
                    <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
                      {reservation.move_in_date ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      {reservation.down_payment ? (
                        <div className="flex items-center gap-2">
                          <div>
                            <p className="text-slate-700">
                              {formatCurrency(reservation.down_payment.amount)}
                            </p>
                            <StatusBadge status={reservation.down_payment.status} />
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreviewTarget(reservation)}
                            aria-label={`View payment proof for ${reservation.user.name}`}
                            title="View Proof"
                            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                          >
                            <Image className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <StatusBadge status="no_proof" />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={reservation.status} />
                    </td>
                    <td className="px-4 py-3">
                      <InlineActionBar
                        ariaLabel={`Actions for ${reservation.user.name}'s reservation`}
                        actions={actionsFor(reservation)}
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

      <ReservationDetailModal
        open={detailTarget !== null}
        reservation={detailTarget}
        onClose={() => setDetailTarget(null)}
      />

      <ConfirmDialog
        open={approveTarget !== null}
        title="Approve Reservation"
        message={
          approveTarget
            ? `Approve ${approveTarget.user.name}'s request for Room ${approveTarget.room?.room_number ?? "—"}? Move-in date: ${
                approveTarget.move_in_date ?? "not specified"
              }. Down payment: ${
                approveTarget.down_payment
                  ? `${formatCurrency(approveTarget.down_payment.amount)} (${approveTarget.down_payment.status})`
                  : "not submitted"
              }.`
            : ""
        }
        errorMessage={actionError}
        confirmLabel="Approve"
        isConfirming={processingId === approveTarget?.id}
        onConfirm={handleConfirmApprove}
        onCancel={() => setApproveTarget(null)}
      />

      <Modal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title="Reject Reservation"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRejectTarget(null)}
              disabled={processingId === rejectTarget?.id}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reject-reservation-form"
              variant="danger"
              disabled={processingId === rejectTarget?.id}
            >
              {processingId === rejectTarget?.id ? "Rejecting..." : "Reject Reservation"}
            </Button>
          </>
        }
      >
        <form id="reject-reservation-form" onSubmit={handleConfirmReject} className="space-y-4">
          <p className="text-sm text-slate-600">
            Reject {rejectTarget?.user.name}'s request for Room {rejectTarget?.room?.room_number ?? "—"}?
            The visitor will be notified with your reason.
          </p>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Reason</span>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Room no longer available for the requested date"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
        </form>
      </Modal>

      <ImagePreviewModal
        open={previewTarget !== null}
        onClose={() => setPreviewTarget(null)}
        imagePath={previewTarget ? getProofImagePath(previewTarget.id) : null}
        title={previewTarget ? `Payment Proof — ${previewTarget.user.name}` : undefined}
      />

      <ConfirmDialog
        open={verifyProofTarget !== null}
        title="Verify Payment Proof"
        message={
          verifyProofTarget
            ? `Confirm that ${verifyProofTarget.user.name}'s payment screenshot is legitimate and matches the required ₱${
                verifyProofTarget.down_payment ? Number(verifyProofTarget.down_payment.amount).toLocaleString() : "400"
              } down payment. This does not yet approve the reservation.`
            : ""
        }
        errorMessage={actionError}
        confirmLabel="Verify Payment"
        isConfirming={processingId === verifyProofTarget?.id}
        onConfirm={handleConfirmVerifyProof}
        onCancel={() => setVerifyProofTarget(null)}
      />

      <Modal
        open={rejectProofTarget !== null}
        onClose={() => setRejectProofTarget(null)}
        title="Reject Payment Proof"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRejectProofTarget(null)}
              disabled={processingId === rejectProofTarget?.id}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reject-proof-form"
              variant="danger"
              disabled={processingId === rejectProofTarget?.id}
            >
              {processingId === rejectProofTarget?.id ? "Rejecting..." : "Reject Proof"}
            </Button>
          </>
        }
      >
        <form id="reject-proof-form" onSubmit={handleConfirmRejectProof} className="space-y-4">
          <p className="text-sm text-slate-600">
            Reject the payment proof submitted by {rejectProofTarget?.user.name}? Admin approval
            will stay blocked and the visitor will be asked to upload a replacement.
          </p>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Reason</span>
            <select
              required
              value={rejectProofReason}
              onChange={(e) => setRejectProofReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="" disabled>
                Select a reason...
              </option>
              <option value="Unreadable screenshot">Unreadable screenshot</option>
              <option value="Incorrect amount">Incorrect amount</option>
              <option value="Invalid reference number">Invalid reference number</option>
              <option value="Duplicate payment">Duplicate payment</option>
              <option value="Wrong payment account">Wrong payment account</option>
              <option value="Other">Other (specify below)</option>
            </select>
          </label>
          {rejectProofReason === "Other" && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Specify Reason</span>
              <textarea
                required
                rows={2}
                value={rejectProofCustomReason}
                onChange={(e) => setRejectProofCustomReason(e.target.value)}
                placeholder="Describe the issue with this proof"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          )}
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
        </form>
      </Modal>

      <DeleteReservationModal
        open={deleteTarget !== null}
        reservation={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => {
          setSuccessMessage(`Reservation for ${deleteTarget?.user.name} was deleted.`);
          load();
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
