import { CalendarCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { StatusBadge } from "../../components/StatusBadge";
import { ResubmitProofModal } from "../../components/reservations/ResubmitProofModal";
import { listMyReservations, type Reservation } from "../../services/reservationService";
import { formatDateOnly } from "../../utils/money";

function formatCurrency(value: string): string {
  return `₱${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function ReservationStatus() {
  const [reservations, setReservations] = useState<Reservation[] | null>(null);
  const [error, setError] = useState(false);
  const [resubmitTarget, setResubmitTarget] = useState<Reservation | null>(null);

  function load() {
    listMyReservations()
      .then(setReservations)
      .catch(() => setError(true));
  }

  useEffect(() => {
    load();
  }, []);

  if (error) {
    return (
      <EmptyState title="Unable to load reservations" description="Please try again shortly." />
    );
  }

  if (!reservations) {
    return <LoadingSpinner label="Loading your reservations..." />;
  }

  if (reservations.length === 0) {
    return (
      <FadeIn>
        <EmptyState
          title="No reservation requests yet"
          description="Browse available rooms on the public site to submit a reservation."
        />
        <div className="mt-4 text-center">
          <Link to="/rooms">
            <Button>Browse rooms</Button>
          </Link>
        </div>
      </FadeIn>
    );
  }

  return (
    <div>
      <FadeIn>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="inline-flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-md shadow-brand-900/15 sm:h-14 sm:w-14">
              <CalendarCheck className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={1.75} aria-hidden />
            </span>
            <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Reservations</h1>
            <p className="mt-1 text-sm text-slate-500">
              Track approvals, down payments, and proof of payment.
            </p>
            </div>
          </div>
          <Link to="/rooms">
            <Button variant="secondary">Browse more rooms</Button>
          </Link>
        </div>
      </FadeIn>

      <div className="mt-6 space-y-4">
        {reservations.map((reservation, index) => (
          <FadeIn key={reservation.id} delay={index * 50}>
            <Card className="border-brand-100 transition-shadow hover:shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-display text-lg font-semibold text-ink">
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
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-sm">
                  <span className="text-slate-500">Down payment</span>
                  <span className="font-medium text-slate-800">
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
                <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {reservation.rejection_reason}
                </p>
              )}

              {reservation.status === "approved" && (
                <p className="mt-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
                  Approved — check{" "}
                  <Link to="/client/room" className="font-semibold underline">
                    My Room
                  </Link>{" "}
                  for your assigned space.
                </p>
              )}

              {reservation.status === "pending" &&
                reservation.down_payment?.status === "rejected" && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                      Your payment proof was rejected
                      {reservation.down_payment.proof_rejection_reason
                        ? `: ${reservation.down_payment.proof_rejection_reason}`
                        : "."}{" "}
                      Please upload a replacement.
                    </p>
                    <Button
                      type="button"
                      className="mt-3"
                      onClick={() => setResubmitTarget(reservation)}
                    >
                      Upload replacement proof
                    </Button>
                  </div>
                )}
            </Card>
          </FadeIn>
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
