import {
  Download,
  FileText,
  Phone,
  PhoneMissed,
  Reply,
  SmilePlus,
  Trash2,
  Video,
} from "lucide-react";
import { useState } from "react";
import { fileUrl, type ChatMessage } from "../../services/chatService";
import { clockTime, duration, fileSize, isEmojiOnly, linkify } from "../../utils/chatFormat";
import { Avatar } from "../Avatar";
import { EmojiPicker, QUICK_REACTIONS } from "./EmojiPicker";

interface MessageBubbleProps {
  message: ChatMessage;
  mine: boolean;
  meId: number;
  showSender: boolean;
  showAvatar: boolean;
  isGroup: boolean;
  canModerate: boolean;
  onReply: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string | null) => void;
  onDelete: (message: ChatMessage) => void;
  onOpenImage: (message: ChatMessage) => void;
  onJumpTo: (messageId: number) => void;
}

function CallEntry({ message, mine }: { message: ChatMessage; mine: boolean }) {
  const meta = message.meta ?? {};
  const isVideo = meta.media === "video";
  const completed = meta.status === "completed";
  const label = completed
    ? `${isVideo ? "Video" : "Voice"} call · ${duration(meta.duration ?? 0)}`
    : meta.status === "declined"
      ? `${isVideo ? "Video" : "Voice"} call declined`
      : mine
        ? `${isVideo ? "Video" : "Voice"} call · no answer`
        : `Missed ${isVideo ? "video" : "voice"} call`;
  const Icon = completed ? (isVideo ? Video : Phone) : PhoneMissed;
  return (
    <div className="my-2 flex justify-center">
      <span
        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm ${
          completed ? "bg-slate-100 text-slate-600" : "bg-rose-50 text-rose-700"
        }`}
      >
        <Icon className="h-4 w-4" aria-hidden />
        {label}
        <span className="text-xs opacity-70">{clockTime(message.created_at)}</span>
      </span>
    </div>
  );
}

export function MessageBubble({
  message,
  mine,
  meId,
  showSender,
  showAvatar,
  isGroup,
  canModerate,
  onReply,
  onReact,
  onDelete,
  onOpenImage,
  onJumpTo,
}: MessageBubbleProps) {
  const [selected, setSelected] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  if (message.kind === "system") {
    return (
      <div className="my-2 flex justify-center px-6 text-center">
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500">{message.body}</span>
      </div>
    );
  }
  if (message.kind === "call") return <CallEntry message={message} mine={mine} />;

  const myReaction = message.reactions.find((r) => r.user_ids.includes(meId))?.emoji ?? null;
  const emojiOnly = message.kind === "text" && !message.is_deleted && isEmojiOnly(message.body ?? "");
  const canDelete = !message.is_deleted && (mine || canModerate);
  const attachment = message.attachment;

  const bubbleTone = mine
    ? "bg-brand-600 text-white"
    : "bg-white text-ink ring-1 ring-slate-200";
  const corner = mine ? "rounded-2xl rounded-br-md" : "rounded-2xl rounded-bl-md";

  const caption = message.body ? (
    <p className="whitespace-pre-wrap break-words">
      {linkify(message.body).map((part, i) =>
        part.href ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 ${mine ? "text-white" : "text-brand-700"}`}
            onClick={(e) => e.stopPropagation()}
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  ) : null;

  let content: React.ReactNode;
  if (message.is_deleted) {
    content = (
      <div className="rounded-2xl border border-dashed border-slate-300 px-3.5 py-2 text-sm italic text-slate-400">
        Message removed
      </div>
    );
  } else if (emojiOnly) {
    content = <div className="px-1 text-4xl leading-tight">{message.body}</div>;
  } else if (message.kind === "image" && attachment) {
    const ratio = attachment.width && attachment.height ? attachment.width / attachment.height : 4 / 3;
    content = (
      <div className={`overflow-hidden ${corner} ${caption ? bubbleTone : ""}`}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenImage(message);
          }}
          className="block"
          aria-label={`Open photo ${attachment.name}`}
        >
          <img
            src={fileUrl(attachment.url)}
            alt={message.body || "Photo"}
            loading="lazy"
            style={{ aspectRatio: String(ratio) }}
            className="max-h-80 w-[min(20rem,62vw)] bg-slate-100 object-cover"
          />
        </button>
        {caption && <div className="px-3.5 py-2 text-[0.95rem]">{caption}</div>}
      </div>
    );
  } else if (message.kind === "video" && attachment) {
    content = (
      <div className={`overflow-hidden ${corner} ${caption ? bubbleTone : ""}`}>
        <video
          src={fileUrl(attachment.url)}
          controls
          preload="metadata"
          playsInline
          className="max-h-80 w-[min(22rem,64vw)] bg-black"
          onClick={(e) => e.stopPropagation()}
        />
        {caption && <div className="px-3.5 py-2 text-[0.95rem]">{caption}</div>}
      </div>
    );
  } else if (message.kind === "audio" && attachment) {
    content = (
      <div className={`${corner} ${bubbleTone} px-2 py-2`}>
        <audio
          src={fileUrl(attachment.url)}
          controls
          preload="metadata"
          className="h-10 w-[min(16rem,62vw)]"
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    );
  } else if (message.kind === "file" && attachment) {
    content = (
      <div className={`${corner} ${bubbleTone} px-3.5 py-2.5`}>
        <a
          href={fileUrl(attachment.download_url)}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-3"
          download={attachment.name}
        >
          <span
            className={`inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${mine ? "bg-white/20" : "bg-brand-50 text-brand-700"}`}
          >
            <FileText className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block max-w-[12rem] truncate text-sm font-semibold sm:max-w-[16rem]">
              {attachment.name}
            </span>
            <span className={`flex items-center gap-1 text-xs ${mine ? "text-white/80" : "text-slate-500"}`}>
              <Download className="h-3 w-3" /> {fileSize(attachment.size)}
            </span>
          </span>
        </a>
        {caption && <div className="mt-2 text-[0.95rem]">{caption}</div>}
      </div>
    );
  } else {
    content = <div className={`${corner} ${bubbleTone} px-3.5 py-2 text-[0.95rem]`}>{caption}</div>;
  }

  const actions = !message.is_deleted && (
    <div
      className={`flex items-center gap-0.5 rounded-full bg-white px-1 py-0.5 shadow-md ring-1 ring-slate-200 transition-opacity ${
        selected ? "opacity-100" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100"
      }`}
    >
      {QUICK_REACTIONS.slice(0, 3).map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onReact(message, myReaction === emoji ? null : emoji);
            setSelected(false);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full text-base hover:bg-slate-100"
          aria-label={`React ${emoji}`}
        >
          {emoji}
        </button>
      ))}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPickerOpen((v) => !v);
        }}
        className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
        aria-label="More reactions"
      >
        <SmilePlus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onReply(message);
          setSelected(false);
        }}
        className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
        aria-label="Reply"
      >
        <Reply className="h-4 w-4" />
      </button>
      {canDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(message);
            setSelected(false);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-rose-600"
          aria-label={mine ? "Unsend" : "Remove message"}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  return (
    <div
      id={`msg-${message.id}`}
      className={`group flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${showSender ? "mt-3" : "mt-0.5"}`}
    >
      {!mine && (
        <div className="w-8 flex-shrink-0">
          {showAvatar && message.sender && (
            <Avatar name={message.sender.name} avatarUrl={message.sender.avatar_url} size="sm" />
          )}
        </div>
      )}
      <div className={`flex max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
        {showSender && isGroup && !mine && message.sender && (
          <span className="mb-1 ml-1 text-xs font-semibold text-slate-500">
            {message.sender.name}
            {message.sender.role === "admin" && (
              <span className="ml-1.5 rounded bg-brand-50 px-1.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-brand-700">
                Admin
              </span>
            )}
          </span>
        )}
        {message.reply_to && (
          <button
            type="button"
            onClick={() => onJumpTo(message.reply_to!.id)}
            className={`mb-[-0.4rem] max-w-full rounded-2xl bg-slate-100 px-3 pb-3 pt-1.5 text-left text-xs text-slate-500 ${mine ? "mr-1" : "ml-1"}`}
          >
            <span className="font-semibold">{message.reply_to.sender_name ?? "Message"}</span>
            <span className="line-clamp-2 block">{message.reply_to.preview}</span>
          </button>
        )}
        <div className={`relative flex items-center gap-2 ${mine ? "flex-row-reverse" : ""}`}>
          <div
            onClick={() => setSelected((v) => !v)}
            className="cursor-default"
            title={new Date(message.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
          >
            {content}
          </div>
          <div className="relative flex-shrink-0">
            {actions}
            {pickerOpen && (
              <div className={`absolute bottom-full z-30 mb-2 ${mine ? "right-0" : "left-0"}`}>
                <EmojiPicker
                  onPick={(emoji) => {
                    onReact(message, emoji);
                    setPickerOpen(false);
                    setSelected(false);
                  }}
                  onClose={() => setPickerOpen(false)}
                />
              </div>
            )}
          </div>
        </div>
        {message.reactions.length > 0 && (
          <div className={`-mt-1.5 flex flex-wrap gap-1 ${mine ? "mr-2 justify-end" : "ml-2"}`}>
            {message.reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                type="button"
                onClick={() => onReact(message, reaction.user_ids.includes(meId) ? null : reaction.emoji)}
                className={`inline-flex items-center gap-1 rounded-full border bg-white px-1.5 py-0.5 text-sm shadow-sm ${
                  reaction.user_ids.includes(meId) ? "border-brand-300 bg-brand-50" : "border-slate-200"
                }`}
                aria-label={`${reaction.emoji} ${reaction.count}`}
              >
                <span>{reaction.emoji}</span>
                {reaction.count > 1 && <span className="text-xs text-slate-500">{reaction.count}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
