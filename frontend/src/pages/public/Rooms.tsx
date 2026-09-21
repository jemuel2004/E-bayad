import { useEffect, useState } from "react";
import { BedDouble } from "lucide-react";
import { EmptyState } from "../../components/EmptyState";
import { FadeIn } from "../../components/FadeIn";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { RoomCard } from "../../components/rooms/RoomCard";
import { listRooms, type Room } from "../../services/roomService";

export function Rooms() {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    listRooms()
      .then(setRooms)
      .catch(() => setError(true));
  }, []);

  return (
    <div>
      <FadeIn className="mb-8 sm:mb-10">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">
          Available Rooms
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          Available Rooms
        </h1>
        <p className="mt-3 max-w-xl text-slate-600">
          Browse open rooms, compare pricing, and reserve the one that fits you.
        </p>
      </FadeIn>

      {error ? (
        <FadeIn>
          <EmptyState
            title="Unable to load rooms"
            description="Please try again later or contact the boarding house directly."
          />
        </FadeIn>
      ) : rooms === null ? (
        <LoadingSpinner label="Loading available rooms..." />
      ) : rooms.length === 0 ? (
        <FadeIn>
          <EmptyState title="No rooms available" description="Please check back soon." />
        </FadeIn>
      ) : (
        <>
          <FadeIn>
            <p className="mb-5 inline-flex items-center gap-2 text-sm text-slate-500">
              <BedDouble size={16} strokeWidth={1.75} className="text-brand-600" aria-hidden />
              {rooms.length} room{rooms.length === 1 ? "" : "s"} listed
            </p>
          </FadeIn>
          <div className="grid grid-cols-1 justify-items-stretch gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {rooms.map((room, index) => (
              <FadeIn key={room.id} delay={Math.min(index, 8) * 70}>
                <RoomCard room={room} />
              </FadeIn>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
