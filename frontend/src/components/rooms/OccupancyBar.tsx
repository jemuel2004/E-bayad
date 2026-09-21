import type { RoomOccupancySummary } from "../../services/roomService";

interface OccupancyBarProps {
  occupancy: RoomOccupancySummary;
}

const BAR_COLORS: Record<string, string> = {
  available: "bg-emerald-500",
  partially_occupied: "bg-sky-500",
  full: "bg-red-500",
  reserved: "bg-violet-500",
  inactive: "bg-amber-400",
  archived: "bg-slate-300",
};

/**
 * Compact "2/4" readout + a small fill bar - the single reusable occupancy
 * indicator used everywhere a room's capacity needs to be shown at a
 * glance (Room Management table, occupants modal).
 */
export function OccupancyBar({ occupancy }: OccupancyBarProps) {
  const fillPercent =
    occupancy.capacity > 0
      ? Math.min(100, (occupancy.occupant_count / occupancy.capacity) * 100)
      : 0;
  const barColor = BAR_COLORS[occupancy.display_status] ?? "bg-slate-400";

  return (
    <div className="w-28">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="font-medium text-slate-800">
          {occupancy.occupant_count}/{occupancy.capacity}
        </span>
        <span>{occupancy.remaining_slots} left</span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${fillPercent}%` }} />
      </div>
    </div>
  );
}
