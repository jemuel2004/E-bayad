import { Link } from "react-router-dom";
import type { Room } from "../../services/roomService";
import { StatusBadge } from "../StatusBadge";
import { RoomPhoto } from "./RoomPhoto";

export function RoomCard({ room }: { room: Room }) {
  return (
    <Link
      to={`/rooms/${room.id}`}
      className="group flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-brand-300 hover:shadow-md"
    >
      <RoomPhoto room={room} className="aspect-[4/3] w-full" showLabel />
      <div className="flex flex-1 flex-col p-5">
        <h2 className="font-display text-base font-semibold text-ink">Room {room.room_number}</h2>
        <p className="text-sm text-slate-500">{room.type}</p>
        <p className="mt-3 text-lg font-bold text-brand-700">
          ₱{Number(room.price).toLocaleString()} / month
        </p>
        <div className="mt-2 flex items-center gap-2">
          <StatusBadge status={room.occupancy.display_status} />
          {room.occupancy.display_status !== "full" && (
            <span className="text-xs text-slate-500">
              {room.occupancy.remaining_slots} slot{room.occupancy.remaining_slots === 1 ? "" : "s"}{" "}
              available
            </span>
          )}
        </div>
        <span className="mt-4 text-sm font-semibold text-brand-700 transition-transform duration-300 group-hover:translate-x-0.5">
          View Room →
        </span>
      </div>
    </Link>
  );
}
