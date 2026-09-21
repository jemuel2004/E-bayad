import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { BackButton } from "../../components/BackButton";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { ReservationModal } from "../../components/reservations/ReservationModal";
import { RoomPhoto } from "../../components/rooms/RoomPhoto";
import { StatusBadge } from "../../components/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { getRoom, type Room } from "../../services/roomService";

export function RoomDetails() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user } = useAuth();
  const location = useLocation();
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState(false);
  const [reservationModalOpen, setReservationModalOpen] = useState(false);

  useEffect(() => {
    if (!roomId) return;
    getRoom(Number(roomId))
      .then(setRoom)
      .catch(() => setError(true));
  }, [roomId]);

  if (error) {
    return (
      <div>
        <BackButton to="/rooms" label="Back to Available Rooms" />
        <div className="mt-4">
          <EmptyState title="Room not found" description="This room may no longer be listed." />
        </div>
      </div>
    );
  }

  if (!room) {
    return <LoadingSpinner label="Loading room details..." />;
  }

  const canReserve =
    room.occupancy.remaining_slots > 0 &&
    room.occupancy.display_status !== "inactive" &&
    room.occupancy.display_status !== "archived";

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4">
        <BackButton to="/rooms" label="Back to Available Rooms" />
      </div>

      <div className="grid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:grid-cols-2">
        <RoomPhoto room={room} className="aspect-[4/3] w-full" showLabel />

        <div className="flex flex-col p-6 lg:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Room {room.room_number}</h1>
              <p className="text-slate-500">{room.type}</p>
            </div>
            <StatusBadge status={room.occupancy.display_status} />
          </div>

          <p className="mt-4 text-2xl font-bold text-brand-700">
            ₱{Number(room.price).toLocaleString()} / month
          </p>
          <p className="mt-1 text-sm text-slate-600">Capacity: {room.capacity} person(s)</p>
          {room.occupancy.display_status !== "full" && (
            <p className="mt-1 text-sm text-slate-600">
              {room.occupancy.remaining_slots} slot
              {room.occupancy.remaining_slots === 1 ? "" : "s"} available
            </p>
          )}

          {room.description && (
            <p className="mt-4 text-sm leading-relaxed text-slate-700">{room.description}</p>
          )}

          {room.amenities && room.amenities.length > 0 && (
            <div className="mt-4">
              <h2 className="text-sm font-semibold text-slate-800">Amenities</h2>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-600">
                {room.amenities.map((amenity) => (
                  <li key={amenity}>{amenity}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6">
            {!canReserve ? (
              <Button disabled>Currently Unavailable</Button>
            ) : !user ? (
              <Link to="/login" state={{ from: location.pathname }}>
                <Button>Login to Reserve</Button>
              </Link>
            ) : (
              <Button onClick={() => setReservationModalOpen(true)}>Reserve This Room</Button>
            )}
          </div>
        </div>
      </div>

      {user && (
        <ReservationModal
          open={reservationModalOpen}
          room={room}
          onClose={() => setReservationModalOpen(false)}
        />
      )}
    </div>
  );
}
