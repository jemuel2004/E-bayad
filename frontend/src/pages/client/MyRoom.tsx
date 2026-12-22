import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CreditCard, DoorOpen } from "lucide-react";
import { PageHeader } from "../../components/PageHeader";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { RoomPhoto } from "../../components/rooms/RoomPhoto";
import { StatusBadge } from "../../components/StatusBadge";
import {
  getDashboardSummary,
  type ClientDashboardSummary,
} from "../../services/clientDashboardService";
import { formatDateOnly } from "../../utils/money";

function formatCurrency(amount: number): string {
  return `₱${amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function MyRoom() {
  const [summary, setSummary] = useState<ClientDashboardSummary | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    getDashboardSummary()
      .then(setSummary)
      .catch(() => setError(true));
  }, []);

  if (error) {
    return <EmptyState title="Unable to load your room" description="Please try again shortly." />;
  }

  if (!summary) {
    return <LoadingSpinner label="Loading your room..." />;
  }

  if (!summary.assigned_room) {
    return (
      <FadeIn>
        <EmptyState
          title="No room assigned yet"
          description="Once the admin approves your reservation, your room details will appear here."
        />
        <div className="mt-4 text-center">
          <Link to="/client/reservation-status">
            <Button variant="secondary">Check reservation status</Button>
          </Link>
        </div>
      </FadeIn>
    );
  }

  const room = summary.assigned_room;
  const rent = summary.monthly_rent ?? Number(room.price);

  return (
    <div className="mx-auto max-w-3xl">
      <FadeIn>
        <PageHeader icon={DoorOpen} title="My Room" description="Your assigned space and rental details." className="mb-0" />
      </FadeIn>

      <FadeIn delay={80} className="mt-6 overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-sm">
        <RoomPhoto room={room} className="aspect-[16/9] w-full" showLabel />
        <div className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">Room {room.room_number}</h2>
              <p className="text-slate-500">{room.type}</p>
            </div>
            <StatusBadge status={room.occupancy?.display_status ?? room.status} />
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-brand-50 px-4 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-brand-700">Monthly rent</p>
              <p className="mt-1 font-display text-lg font-bold text-brand-800">
                {formatCurrency(rent)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Capacity</p>
              <p className="mt-1 font-display text-lg font-bold text-ink">
                {room.capacity} person{room.capacity === 1 ? "" : "s"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Balance</p>
              <p
                className={`mt-1 font-display text-lg font-bold ${
                  summary.remaining_balance > 0 ? "text-rose-700" : "text-brand-700"
                }`}
              >
                {formatCurrency(summary.remaining_balance)}
              </p>
            </div>
          </div>

          {room.description && (
            <p className="mt-5 text-sm leading-relaxed text-slate-700">{room.description}</p>
          )}

          {room.amenities && room.amenities.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-ink">Amenities</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {room.amenities.map((amenity) => (
                  <li
                    key={amenity}
                    className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
                  >
                    {amenity}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
            <Link to="/client/payments">
              <Button>
                <CreditCard size={16} /> View payments
              </Button>
            </Link>
            <Link to="/client/settings/profile">
              <Button variant="secondary">
                Profile <ArrowRight size={14} />
              </Button>
            </Link>
          </div>
        </div>
      </FadeIn>

      {summary.next_payment_due_date && summary.remaining_balance > 0 && (
        <FadeIn delay={140} className="mt-4">
          <Card className="border-amber-200 bg-amber-50/60">
            <p className="text-sm text-amber-900">
              Next payment due{" "}
              <span className="font-semibold">
                {formatDateOnly(summary.next_payment_due_date)}
              </span>
              .{" "}
              <Link to="/client/payments" className="font-semibold underline">
                See what&apos;s owed
              </Link>
            </p>
          </Card>
        </FadeIn>
      )}
    </div>
  );
}
