import { Mic, Paperclip, SendHorizontal, Smile, Square, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../../services/chatService";
import { duration } from "../../utils/chatFormat";
import { EmojiPicker } from "./EmojiPicker";

interface ComposerProps {
  disabledReason: string | null;
  allowVideo: boolean;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  onSendText: (text: string) => void;
  onSendFiles: (files: File[]) => void;
  onSendVoice: (blob: Blob, filename: string) => void;
  onTyping: () => void;
  autoFocusKey: number;
}

function pickRecorderMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const type of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported?.(type)) return type;
  }
  return "";
}

export function Composer({
  disabledReason,
  allowVideo,
  replyTo,
  onCancelReply,
  onSendText,
  onSendFiles,
  onSendVoice,
  onTyping,
  autoFocusKey,
}: ComposerProps) {
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    textareaRef.current?.focus();
  }, [autoFocusKey, replyTo]);

  // Auto-grow up to ~6 lines.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  useEffect(
    () => () => {
      window.clearInterval(timerRef.current);
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  if (disabledReason) {
    return (
      <div className="border-t border-slate-200 bg-white px-4 py-4 text-center text-sm text-slate-500">
        {disabledReason}
      </div>
    );
  }

  function submit() {
    const value = text.trim();
    if (!value) return;
    onSendText(value);
    setText("");
  }

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) {
      setText((t) => t + emoji);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  async function startRecording() {
    setRecordError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecordError("Voice messages need a secure connection (https:// or localhost).");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickRecorderMime();
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(timerRef.current);
        setRecording(false);
        if (discardRef.current || chunksRef.current.length === 0) return;
        const type = recorder.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        onSendVoice(blob, `voice-message.${ext}`);
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        setRecordSeconds(elapsed);
        if (elapsed >= 180) recorder.stop(); // 3-minute cap
      }, 250);
    } catch {
      setRecordError("Microphone access was blocked. Allow it in your browser to record voice messages.");
    }
  }

  function stopRecording(discard: boolean) {
    discardRef.current = discard;
    recorderRef.current?.stop();
  }

  const accept = [
    "image/*",
    allowVideo ? "video/*" : "",
    ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip",
  ]
    .filter(Boolean)
    .join(",");

  return (
    <div className="border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-4">
      {replyTo && (
        <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-brand-500 bg-brand-50/60 px-3 py-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-brand-800">
              Replying to {replyTo.sender?.name ?? "message"}
            </p>
            <p className="truncate text-slate-600">
              {replyTo.body || (replyTo.kind === "image" ? "📷 Photo" : replyTo.kind === "video" ? "🎬 Video" : replyTo.kind === "audio" ? "🎤 Voice message" : replyTo.attachment?.name ?? "")}
            </p>
          </div>
          <button type="button" onClick={onCancelReply} aria-label="Cancel reply" className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {recordError && <p className="mb-2 text-sm text-rose-600">{recordError}</p>}

      {recording ? (
        <div className="flex items-center gap-3 rounded-2xl bg-rose-50 px-3 py-2">
          <button
            type="button"
            onClick={() => stopRecording(true)}
            aria-label="Discard recording"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-rose-600 hover:bg-rose-100"
          >
            <Trash2 className="h-5 w-5" />
          </button>
          <span className="flex flex-1 items-center gap-2 text-[0.95rem] font-medium text-rose-700">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
            Recording… {duration(recordSeconds)}
          </span>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            aria-label="Send voice message"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <Square className="h-3.5 w-3.5 fill-current" /> Send
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach photo, video or file"
            title="Photo, video or file"
            className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-brand-700 transition-colors hover:bg-brand-50"
          >
            <Paperclip className="h-5 w-5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={accept}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) onSendFiles(files);
            }}
          />
          <div className="relative flex min-w-0 flex-1 items-end rounded-3xl bg-slate-100 pr-1 focus-within:ring-2 focus-within:ring-brand-300">
            <textarea
              ref={textareaRef}
              rows={1}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                onTyping();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files);
                if (files.length) {
                  e.preventDefault();
                  onSendFiles(files);
                }
              }}
              placeholder="Write a message…"
              aria-label="Message"
              className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-4 py-2.5 text-[0.95rem] leading-6 text-ink outline-none placeholder:text-slate-400"
            />
            <div className="relative">
              <button
                type="button"
                onClick={() => setEmojiOpen((v) => !v)}
                aria-label="Emoji"
                className="mb-0.5 inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:text-brand-700"
              >
                <Smile className="h-5 w-5" />
              </button>
              {emojiOpen && (
                <div className="absolute bottom-full right-0 z-30 mb-2">
                  <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} />
                </div>
              )}
            </div>
          </div>
          {text.trim() ? (
            <button
              type="button"
              onClick={submit}
              aria-label="Send"
              className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm transition-all hover:bg-brand-700 active:scale-95"
            >
              <SendHorizontal className="h-5 w-5" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void startRecording()}
                aria-label="Record a voice message"
                title="Voice message"
                className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-brand-700 transition-colors hover:bg-brand-50"
              >
                <Mic className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onSendText("👍")}
                aria-label="Send a thumbs up"
                className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-2xl transition-transform hover:scale-110"
              >
                👍
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
