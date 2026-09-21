import { useState } from "react";
import { resolveImageUrl } from "../../utils/imageUrl";
import type { Room } from "../../services/roomService";

interface RoomPhotoProps {
  room: Pick<Room, "room_number" | "images">;
  className?: string;
  showLabel?: boolean;
}

function PlaceholderIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Z"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="9" cy="10" r="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="m5 17 4.5-4.5a2 2 0 0 1 2.83 0L19 19" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/**
 * Single source of truth for resolving and rendering a room's primary image
 * (admin table thumbnail, Available Rooms card, Room Details hero). Falls
 * back to a placeholder both when a room has no images and when the image
 * URL fails to load, so a broken-image icon never reaches the user.
 */
export function RoomPhoto({ room, className = "", showLabel = false }: RoomPhotoProps) {
  const [failed, setFailed] = useState(false);
  const primary = room.images.find((img) => img.is_primary) ?? room.images[0];
  const url = resolveImageUrl(primary?.file_path);

  if (!url || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400 ${className}`}
      >
        <PlaceholderIcon className="h-6 w-6" />
        {showLabel && <span className="text-xs font-medium">No image available</span>}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={`Room ${room.room_number}`}
      className={`object-cover ${className}`}
      onError={() => setFailed(true)}
    />
  );
}
