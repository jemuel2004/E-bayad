import { Users } from "lucide-react";
import type { Conversation } from "../../services/chatService";
import { Avatar } from "../Avatar";

interface ChatAvatarProps {
  conversation: Pick<Conversation, "kind" | "name" | "avatar_url" | "is_default">;
  online?: boolean;
  size?: "sm" | "md" | "lg";
}

const GROUP_SIZES = {
  sm: "h-8 w-8",
  md: "h-11 w-11",
  lg: "h-14 w-14",
};

export function ChatAvatar({ conversation, online = false, size = "md" }: ChatAvatarProps) {
  return (
    <span className="relative inline-flex flex-shrink-0">
      {conversation.kind === "group" ? (
        <span
          className={`inline-flex items-center justify-center rounded-full ${GROUP_SIZES[size]} ${
            conversation.is_default
              ? "bg-gradient-to-br from-brand-500 to-brand-800 text-white"
              : "bg-gradient-to-br from-sky-100 to-brand-100 text-brand-800"
          }`}
          aria-hidden
        >
          <Users className={size === "sm" ? "h-4 w-4" : size === "lg" ? "h-7 w-7" : "h-5 w-5"} />
        </span>
      ) : (
        <span className={size === "md" ? "[&>*]:h-11 [&>*]:w-11" : ""}>
          <Avatar name={conversation.name} avatarUrl={conversation.avatar_url} size={size} />
        </span>
      )}
      {online && (
        <span
          className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500"
          aria-label="Online"
        />
      )}
    </span>
  );
}
