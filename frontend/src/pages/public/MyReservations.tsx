import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { ResubmitProofModal } from "../../components/reservations/ResubmitProofModal";
import { listMyReservations, type Reservation } from "../../services/reservationService";
import { formatDateOnly } from "../../utils/money";

function formatCurrency(value: string): string {
  return `₱${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function MyReservations() {
  const { user, isLoading } = useAuth();
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [error, setError] = useState(false);
  const [resubmitTarget, setResubmitTarget] = useState<Reservation | null>(null);

  function load() {
    listMyReservations()
      .then(setReservations)
      .catch(() => setError(true));
  }

  useEffect(() => {
    if (!user) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Wait for the session to be restored (e.g. after a page refresh) before
  // deciding that someone isn't signed in.
  if (isLoading) {
    return <LoadingSpinner label="Loading your reservations..." />;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: "/my-reservations" }} />;
  }

  if (error) {
    return (
      <EmptyState title="Unable to load your reservations" description="Please try again shortly." />
    );
  }

  if (!reservations) {
    return <LoadingSpinner label="Loading your reservations..." />;
  }

  if (reservations.length === 0) {
    return (
      <EmptyState
        title="No reservation requests yet"
        description="Reserve a room from Available Rooms to see its status here."
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold text-slate-900">My Reservations</h1>
      <div className="space-y-4">
        {reservations.map((reservation) => (
          <Card key={reservation.id}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-medium text-slate-800">
                  {reservation.room
                    ? `Room ${reservation.room.room_number} — ${reservation.room.type}`
                    : "Room no longer linked"}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Move-in: {reservation.move_in_date ? formatDateOnly(reservation.move_in_date) : "not specified"}
                </p>
                {reservation.notes && (
                  <p className="mt-1 text-sm text-slate-500">{reservation.notes}</p>
                )}
              </div>
              <StatusBadge status={reservation.status} />
            </div>

            {reservation.down_payment && (
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-sm">
                <span className="text-slate-500">Down payment:</span>
                <span className="text-slate-700">
                  {formatCurrency(reservation.down_payment.amount)} sent
                </span>
                {reservation.down_payment.recorded_amount &&
                  Number(reservation.down_payment.recorded_amount) !== Number(reservation.down_payment.amount) && (
                    <span className="text-slate-500">
                      · received {formatCurrency(reservation.down_payment.recorded_amount)}
                    </span>
                  )}
                <StatusBadge status={reservation.down_payment.status} />
              </div>
            )}

            {reservation.status === "rejected" && reservation.rejection_reason && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {reservation.rejection_reason}
              </p>
            )}

            {reservation.status === "pending" &&
              reservation.down_payment?.status === "rejected" && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    Your payment proof was rejected
                    {reservation.down_payment.proof_rejection_reason
                      ? `: ${reservation.down_payment.proof_rejection_reason}`
                      : "."}{" "}
                    Please upload a replacement.
                  </p>
                  <Button
                    type="button"
                    className="mt-2"
                    onClick={() => setResubmitTarget(reservation)}
                  >
                    Upload Replacement Proof
                  </Button>
                </div>
              )}
          </Card>
        ))}
      </div>

      <ResubmitProofModal
        open={resubmitTarget !== null}
        reservation={resubmitTarget}
        onClose={() => setResubmitTarget(null)}
        onSubmitted={load}
      />
    </div>
  );
}
