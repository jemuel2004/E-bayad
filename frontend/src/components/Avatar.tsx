import { useEffect, useState } from "react";
import { resolveImageUrl } from "../utils/imageUrl";

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
}

const sizeClasses = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-lg",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({ name, avatarUrl, size = "md" }: AvatarProps) {
  const sizeClass = sizeClasses[size];
  // Resets whenever the URL itself changes (e.g. a fresh Google photo after
  // re-login) so a previous load failure doesn't stick around forever.
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [avatarUrl]);

  const src = resolveImageUrl(avatarUrl);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={`flex-shrink-0 rounded-full object-cover ${sizeClass}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex flex-shrink-0 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700 ${sizeClass}`}
    >
      {getInitials(name)}
    </div>
  );
}
