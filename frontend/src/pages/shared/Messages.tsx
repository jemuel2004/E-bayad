import {
  ArrowLeft,
  Info,
  MessageCirclePlus,
  Phone,
  Search,
  UploadCloud,
  Users,
  Video,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChatAvatar } from "../../components/chat/ChatAvatar";
import { Composer } from "../../components/chat/Composer";
import { ConversationInfo } from "../../components/chat/ConversationInfo";
import { MessageBubble } from "../../components/chat/MessageBubble";
import { NewConversationModal } from "../../components/chat/NewConversationModal";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ImagePreviewModal } from "../../components/ImagePreviewModal";
import { Avatar } from "../../components/Avatar";
import { useAuth } from "../../context/AuthContext";
import { useCall } from "../../context/CallContext";
import { useChat, useChatEvents } from "../../context/ChatContext";
import {
  addMembers,
  createGroup,
  deleteGroup,
  deleteMessage,
  getConversation,
  listConversations,
  listMessages,
  markConversationRead,
  openDirect,
  reactToMessage,
  removeMember,
  removeReaction,
  sendAttachment,
  sendText,
  updateGroup,
  updateMember,
  type ChatMember,
  type ChatMessage,
  type Conversation,
  type ConversationDetail,
} from "../../services/chatService";
import { dayLabel, sameDay, shortTime } from "../../utils/chatFormat";
import { getApiErrorMessage } from "../../utils/errorMessage";

interface Upload {
  key: string;
  name: string;
  progress: number;
  error?: string;
}

type ListFilter = "all" | "unread" | "groups";

const GROUP_GAP_MS = 5 * 60 * 1000;

function upsertMessage(list: ChatMessage[], message: ChatMessage): ChatMessage[] {
  const index = list.findIndex((m) => m.id === message.id);
  if (index === -1) return [...list, message].sort((a, b) => a.id - b.id);
  const next = list.slice();
  next[index] = message;
  return next;
}

export function Messages() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const params = useParams();
  const basePath = user?.role === "admin" ? "/admin/messages" : "/client/messages";
  const selectedId = params.conversationId ? Number(params.conversationId) : null;

  const chat = useChat();
  const { bootstrap, onlineUserIds, typingByConversation, activeCalls, send, setUnreadTotal, setViewingConversation, status } = chat;
  const { startCall, joinActiveCall, phase, call: currentCall } = useCall();
  const meId = bootstrap?.me.id ?? user?.id ?? 0;

  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [listError, setListError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListFilter>("all");

  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [lightbox, setLightbox] = useState<ChatMessage | null>(null);
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null);
  const [modal, setModal] = useState<"direct" | "group" | "add" | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; label: string; run: () => Promise<void> } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const lastTypingSent = useRef(0);
  const selectedRef = useRef<number | null>(selectedId);
  selectedRef.current = selectedId;

  // ------------------------------------------------------------ loading
  const loadConversations = useCallback(async () => {
    try {
      setConversations(await listConversations());
      setListError(false);
    } catch {
      setListError(true);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const loadDetail = useCallback(async (id: number) => {
    try {
      const data = await getConversation(id);
      if (selectedRef.current === id) setDetail(data);
    } catch {
      if (selectedRef.current === id) navigate(basePath, { replace: true });
    }
  }, [basePath, navigate]);

  const scrollToBottom = useCallback((smooth = false) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    });
  }, []);

  const markRead = useCallback(
    (conversationId: number, list: ChatMessage[]) => {
      const last = list[list.length - 1];
      if (!last || document.visibilityState !== "visible") return;
      markConversationRead(conversationId, last.id)
        .then(setUnreadTotal)
        .catch(() => undefined);
      setConversations((current) =>
        current?.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c)) ?? current,
      );
    },
    [setUnreadTotal],
  );

  useEffect(() => {
    setViewingConversation(selectedId);
    return () => setViewingConversation(null);
  }, [selectedId, setViewingConversation]);

  useEffect(() => {
    setDetail(null);
    setMessages([]);
    setReplyTo(null);
    setSendError(null);
    setUploads([]);
    setInfoOpen(false);
    if (selectedId == null) return;
    let cancelled = false;
    setLoadingMessages(true);
    void loadDetail(selectedId);
    listMessages(selectedId)
      .then((page) => {
        if (cancelled) return;
        setMessages(page.items);
        setHasMore(page.has_more);
        nearBottomRef.current = true;
        scrollToBottom();
        markRead(selectedId, page.items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, loadDetail, markRead, scrollToBottom]);

  // Mark read when coming back to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && selectedRef.current) {
        markRead(selectedRef.current, messages);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [markRead, messages]);

  async function loadOlder() {
    if (!selectedId || !hasMore || loadingOlder || messages.length === 0) return;
    const el = scrollRef.current;
    const previousHeight = el?.scrollHeight ?? 0;
    setLoadingOlder(true);
    try {
      const page = await listMessages(selectedId, messages[0].id);
      setMessages((current) => [...page.items, ...current]);
      setHasMore(page.has_more);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - previousHeight;
      });
    } finally {
      setLoadingOlder(false);
    }
  }

  // ------------------------------------------------------------ realtime
  useChatEvents((event) => {
    switch (event.type) {
      case "message.new": {
        const message = event.message as ChatMessage;
        const conversationId = message.conversation_id;
        setConversations((current) => {
          if (!current) return current;
          const existing = current.find((c) => c.id === conversationId);
          if (!existing) {
            void loadConversations();
            return current;
          }
          const fromMe = message.sender?.id === meId;
          const updated: Conversation = {
            ...existing,
            last_message: {
              id: message.id,
              kind: message.kind,
              preview:
                message.kind === "text"
                  ? message.body ?? ""
                  : message.kind === "image"
                    ? "📷 Photo"
                    : message.kind === "video"
                      ? "🎬 Video"
                      : message.kind === "audio"
                        ? "🎤 Voice message"
                        : message.kind === "file"
                          ? `📎 ${message.attachment?.name ?? "File"}`
                          : message.kind === "call"
                            ? "📞 Call"
                            : message.body ?? "",
              sender_id: message.sender?.id ?? null,
              sender_name: message.sender?.name ?? null,
              created_at: message.created_at,
            },
            last_message_at: message.created_at,
            unread_count:
              fromMe || conversationId === selectedRef.current ? existing.unread_count : existing.unread_count + 1,
          };
          return [updated, ...current.filter((c) => c.id !== conversationId)];
        });
        if (conversationId === selectedRef.current) {
          setMessages((current) => upsertMessage(current, message));
          if (message.sender?.id !== meId) markRead(conversationId, [message]);
          if (nearBottomRef.current || message.sender?.id === meId) scrollToBottom(true);
        }
        break;
      }
      case "message.updated": {
        const message = event.message as ChatMessage;
        if (message.conversation_id === selectedRef.current) {
          setMessages((current) => upsertMessage(current, message));
        }
        break;
      }
      case "read": {
        if (event.conversation_id === selectedRef.current) {
          setDetail((current) =>
            current
              ? {
                  ...current,
                  members: current.members.map((m) =>
                    m.user.id === event.user_id ? { ...m, last_read_message_id: event.message_id as number } : m,
                  ),
                }
              : current,
          );
        }
        break;
      }
      case "conversation.updated": {
        void loadConversations();
        if (event.conversation_id === selectedRef.current) void loadDetail(event.conversation_id as number);
        break;
      }
      case "conversation.removed": {
        setConversations((current) => current?.filter((c) => c.id !== event.conversation_id) ?? current);
        if (event.conversation_id === selectedRef.current) navigate(basePath, { replace: true });
        break;
      }
      case "reconnected": {
        void loadConversations();
        const id = selectedRef.current;
        if (id) {
          void loadDetail(id);
          listMessages(id)
            .then((page) => {
              setMessages(page.items);
              setHasMore(page.has_more);
            })
            .catch(() => undefined);
        }
        break;
      }
    }
  });

  // ------------------------------------------------------------ actions
  const selected = useMemo(
    () => conversations?.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );
  const current: Conversation | ConversationDetail | null = detail ?? selected;

  function handleTyping() {
    if (!selectedId) return;
    const now = Date.now();
    if (now - lastTypingSent.current > 2500) {
      lastTypingSent.current = now;
      send({ type: "typing", conversation_id: selectedId });
    }
  }

  async function handleSendText(text: string) {
    if (!selectedId) return;
    setSendError(null);
    const reply = replyTo;
    setReplyTo(null);
    try {
      const message = await sendText(selectedId, text, reply?.id);
      setMessages((list) => upsertMessage(list, message));
      scrollToBottom(true);
    } catch (error) {
      setSendError(getApiErrorMessage(error, "Your message wasn't sent. Check your connection and try again."));
    }
  }

  function limitFor(file: File | Blob): { mb: number; label: string } {
    const type = file.type;
    const limits = bootstrap?.limits ?? { image_mb: 10, video_mb: 50, audio_mb: 10, file_mb: 20 };
    if (type.startsWith("image/")) return { mb: limits.image_mb, label: "Photos" };
    if (type.startsWith("video/")) return { mb: limits.video_mb, label: "Videos" };
    if (type.startsWith("audio/")) return { mb: limits.audio_mb, label: "Voice messages" };
    return { mb: limits.file_mb, label: "Files" };
  }

  async function uploadOne(file: File | Blob, filename: string) {
    if (!selectedId) return;
    const conversationId = selectedId;
    const key = `${Date.now()}-${Math.random()}`;
    const { mb, label } = limitFor(file);
    if (file.size > mb * 1024 * 1024) {
      setSendError(`${filename} is too large. ${label} can be up to ${mb}MB.`);
      return;
    }
    if (file.type.startsWith("video/") && bootstrap && !bootstrap.permissions.allow_video_uploads) {
      setSendError("Sending videos is turned off by the admin.");
      return;
    }
    setUploads((list) => [...list, { key, name: filename, progress: 0 }]);
    scrollToBottom(true);
    const reply = replyTo;
    setReplyTo(null);
    try {
      const message = await sendAttachment(conversationId, file, {
        filename,
        replyToId: reply?.id,
        onProgress: (p) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, progress: p } : u))),
      });
      if (selectedRef.current === conversationId) setMessages((list) => upsertMessage(list, message));
      setUploads((list) => list.filter((u) => u.key !== key));
      scrollToBottom(true);
    } catch (error) {
      setUploads((list) => list.filter((u) => u.key !== key));
      setSendError(getApiErrorMessage(error, `${filename} couldn't be sent.`));
    }
  }

  async function handleFiles(files: File[]) {
    setSendError(null);
    for (const file of files.slice(0, 10)) {
      await uploadOne(file, file.name);
    }
  }

  async function handleReact(message: ChatMessage, emoji: string | null) {
    try {
      const updated = emoji ? await reactToMessage(message.id, emoji) : await removeReaction(message.id);
      setMessages((list) => upsertMessage(list, updated));
    } catch (error) {
      setSendError(getApiErrorMessage(error, "Couldn't add that reaction."));
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setConfirmBusy(true);
    try {
      const updated = await deleteMessage(toDelete.id);
      setMessages((list) => upsertMessage(list, updated));
      setToDelete(null);
    } catch (error) {
      setSendError(getApiErrorMessage(error, "Couldn't remove that message."));
      setToDelete(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  function jumpTo(messageId: number) {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-brand-300", "rounded-2xl");
      window.setTimeout(() => el.classList.remove("ring-2", "ring-brand-300", "rounded-2xl"), 1500);
    }
  }

  async function openDirectWith(userId: number) {
    const conversation = await openDirect(userId);
    await loadConversations();
    navigate(`${basePath}/${conversation.id}`);
  }

  async function runConfirm() {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      await confirmAction.run();
      setConfirmAction(null);
    } catch (error) {
      setSendError(getApiErrorMessage(error, "That didn't work. Please try again."));
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  // ------------------------------------------------------------ derived
  const visibleConversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (conversations ?? []).filter((c) => {
      if (filter === "unread" && c.unread_count === 0) return false;
      if (filter === "groups" && c.kind !== "group") return false;
      return !q || c.name.toLowerCase().includes(q);
    });
  }, [conversations, filter, query]);

  const typing = selectedId ? (typingByConversation[selectedId] ?? []).filter((t) => t.userId !== meId) : [];
  const activeCall = selectedId ? activeCalls[selectedId] : undefined;
  const inThisCall = phase !== "idle" && currentCall?.conversation_id === selectedId;
  const otherOnline = current?.other_user ? onlineUserIds.has(current.other_user.id) : false;

  const disabledReason = !current
    ? null
    : current.can_post
      ? null
      : current.is_muted
        ? "An admin has muted you in this group. You can still read messages."
        : current.kind === "direct"
          ? "You can't reply in this conversation anymore."
          : "You can't post in this group.";

  const lastMine = [...messages].reverse().find((m) => m.sender?.id === meId && m.kind !== "system");
  const seenBy =
    lastMine && detail
      ? detail.members.filter(
          (m) => m.user.id !== meId && (m.last_read_message_id ?? 0) >= lastMine.id,
        )
      : [];

  const subtitle = (() => {
    if (!current) return "";
    if (typing.length) {
      return typing.length === 1 ? `${typing[0].name.split(" ")[0]} is typing…` : "Several people are typing…";
    }
    if (current.kind === "direct") return otherOnline ? "Active now" : current.other_user?.subtitle ?? "";
    const online = detail?.members.filter((m) => m.user.id !== meId && onlineUserIds.has(m.user.id)).length ?? 0;
    return `${current.member_count} members${online ? ` · ${online} online` : ""}`;
  })();

  // ------------------------------------------------------------ render
  const listPane = (
    <section
      className={`flex h-full min-h-0 w-full flex-col border-r border-slate-200 bg-white md:w-[22rem] md:flex-shrink-0 lg:w-[24rem] ${
        selectedId ? "hidden md:flex" : "flex"
      }`}
      aria-label="Conversations"
    >
      <div className="space-y-3 border-b border-slate-100 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl font-bold text-ink">Messages</h1>
          <div className="flex items-center gap-1">
            {bootstrap?.permissions.can_create_groups && (
              <button
                type="button"
                onClick={() => setModal("group")}
                title="Create a group"
                aria-label="Create a group"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200"
              >
                <Users className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setModal("direct")}
              title="New message"
              aria-label="New message"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm hover:bg-brand-700"
            >
              <MessageCirclePlus className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="w-full rounded-full bg-slate-100 py-2.5 pl-9 pr-4 text-[0.95rem] outline-none focus:bg-white focus:ring-2 focus:ring-brand-200"
          />
        </div>
        <div className="flex gap-1.5" role="tablist" aria-label="Filter conversations">
          {(["all", "unread", "groups"] as ListFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold capitalize transition-colors ${
                filter === f ? "bg-brand-50 text-brand-800" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {status !== "online" && (
        <div className="flex items-center gap-2 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          <WifiOff className="h-4 w-4" /> {status === "connecting" ? "Connecting…" : "Reconnecting…"}
        </div>
      )}

      <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2 scroll-thin">
        {conversations === null && !listError && (
          <li className="px-3 py-8 text-center text-sm text-slate-500">Loading conversations…</li>
        )}
        {listError && (
          <li className="px-3 py-8 text-center text-sm text-rose-600">
            Couldn't load conversations.{" "}
            <button type="button" className="font-semibold underline" onClick={() => void loadConversations()}>
              Try again
            </button>
          </li>
        )}
        {conversations !== null && visibleConversations.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-slate-500">
            {query || filter !== "all" ? "No conversations match." : "No conversations yet."}
          </li>
        )}
        {visibleConversations.map((conversation) => {
          const active = conversation.id === selectedId;
          const online = conversation.other_user ? onlineUserIds.has(conversation.other_user.id) : false;
          const isTyping = (typingByConversation[conversation.id] ?? []).some((t) => t.userId !== meId);
          const preview = conversation.last_message;
          const prefix =
            preview && preview.sender_id === meId
              ? "You: "
              : preview && conversation.kind === "group" && preview.sender_name && preview.kind !== "system"
                ? `${preview.sender_name.split(" ")[0]}: `
                : "";
          const unread = conversation.unread_count > 0;
          return (
            <li key={conversation.id}>
              <button
                type="button"
                onClick={() => navigate(`${basePath}/${conversation.id}`)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                  active ? "bg-brand-50" : "hover:bg-slate-50"
                }`}
                aria-current={active ? "true" : undefined}
              >
                <ChatAvatar conversation={conversation} online={online} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate text-[0.95rem] ${unread ? "font-bold text-ink" : "font-semibold text-ink"}`}>
                      {conversation.name}
                    </span>
                    <span className={`flex-shrink-0 text-xs ${unread ? "font-semibold text-brand-700" : "text-slate-400"}`}>
                      {shortTime(preview?.created_at)}
                    </span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${isTyping ? "italic text-brand-700" : unread ? "font-semibold text-ink" : "text-slate-500"}`}>
                      {isTyping ? "typing…" : preview ? `${prefix}${preview.preview}` : conversation.is_default ? "Say hello to everyone 👋" : "No messages yet"}
                    </span>
                    {activeCalls[conversation.id] && (
                      <span className="flex-shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                        On call
                      </span>
                    )}
                    {unread && (
                      <span className="inline-flex min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 px-1.5 py-0.5 text-xs font-bold text-white">
                        {conversation.unread_count > 99 ? "99+" : conversation.unread_count}
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );

  const emptyPane = (
    <section className="hidden flex-1 flex-col items-center justify-center gap-4 bg-sand px-6 text-center md:flex">
      <span className="inline-flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-brand-500 to-brand-800 text-white shadow-lg">
        <MessageCirclePlus className="h-9 w-9" />
      </span>
      <div>
        <h2 className="font-display text-xl font-semibold text-ink">Your messages</h2>
        <p className="mt-1 max-w-sm text-[0.95rem] text-slate-500">
          Pick a conversation, or start a new one. You can send photos, videos, voice messages and files, and start voice or video calls.
        </p>
      </div>
    </section>
  );

  const chatPane = current && (
    <section
      className="relative flex min-w-0 flex-1 flex-col bg-sand"
      onDragOver={(e) => {
        if (current.can_post && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length && current.can_post) void handleFiles(files);
      }}
    >
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-4">
        <button
          type="button"
          onClick={() => navigate(basePath)}
          aria-label="Back to conversations"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 md:hidden"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <button type="button" onClick={() => setInfoOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <ChatAvatar conversation={current} online={otherOnline} />
          <span className="min-w-0">
            <span className="block truncate font-display text-[1.05rem] font-semibold text-ink">{current.name}</span>
            <span className={`block truncate text-sm ${typing.length ? "text-brand-700" : "text-slate-500"}`}>{subtitle}</span>
          </span>
        </button>
        {current.can_call && bootstrap?.permissions.allow_calls && (
          <>
            <button
              type="button"
              onClick={() => void startCall(current.id, "audio")}
              disabled={phase !== "idle" || Boolean(activeCall)}
              aria-label="Start voice call"
              title="Voice call"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50 disabled:opacity-40"
            >
              <Phone className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => void startCall(current.id, "video")}
              disabled={phase !== "idle" || Boolean(activeCall)}
              aria-label="Start video call"
              title="Video call"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50 disabled:opacity-40"
            >
              <Video className="h-5 w-5" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setInfoOpen((v) => !v)}
          aria-label="Conversation details"
          aria-pressed={infoOpen}
          className={`inline-flex h-10 w-10 items-center justify-center rounded-full ${infoOpen ? "bg-brand-50 text-brand-700" : "text-slate-500 hover:bg-slate-100"}`}
        >
          <Info className="h-5 w-5" />
        </button>
      </header>

      {activeCall && !inThisCall && (
        <div className="flex items-center justify-between gap-3 bg-emerald-600 px-4 py-2.5 text-sm text-white">
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
            {activeCall.media === "video" ? "Video" : "Voice"} call in progress · {activeCall.participant_ids.length} in call
          </span>
          <button
            type="button"
            onClick={() => void joinActiveCall(activeCall)}
            disabled={phase !== "idle"}
            className="rounded-full bg-white px-3.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
          >
            Join
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          if (el.scrollTop < 80) void loadOlder();
        }}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 scroll-thin sm:px-6"
        aria-live="polite"
      >
        {loadingOlder && <p className="py-2 text-center text-xs text-slate-400">Loading earlier messages…</p>}
        {!hasMore && !loadingMessages && messages.length > 0 && (
          <div className="mb-6 flex flex-col items-center gap-2 text-center">
            <ChatAvatar conversation={current} size="lg" />
            <p className="font-display text-base font-semibold text-ink">{current.name}</p>
            <p className="text-xs text-slate-400">This is the beginning of the conversation.</p>
          </div>
        )}
        {loadingMessages && <p className="py-10 text-center text-sm text-slate-400">Loading messages…</p>}
        {!loadingMessages && messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <ChatAvatar conversation={current} size="lg" />
            <p className="font-display text-lg font-semibold text-ink">{current.name}</p>
            <p className="max-w-xs text-sm text-slate-500">
              No messages yet. Say hi 👋
            </p>
          </div>
        )}
        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const next = messages[index + 1];
          const mine = message.sender?.id === meId;
          const newDay = !previous || !sameDay(previous.created_at, message.created_at);
          const sameSenderAsPrev =
            previous &&
            !newDay &&
            previous.sender?.id === message.sender?.id &&
            previous.kind !== "system" &&
            previous.kind !== "call" &&
            new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() < GROUP_GAP_MS;
          const sameSenderAsNext =
            next &&
            sameDay(next.created_at, message.created_at) &&
            next.sender?.id === message.sender?.id &&
            next.kind !== "system" &&
            next.kind !== "call" &&
            new Date(next.created_at).getTime() - new Date(message.created_at).getTime() < GROUP_GAP_MS;
          return (
            <div key={message.id}>
              {newDay && (
                <div className="my-4 flex items-center gap-3">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{dayLabel(message.created_at)}</span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
              )}
              <MessageBubble
                message={message}
                mine={mine}
                meId={meId}
                isGroup={current.kind === "group"}
                showSender={!sameSenderAsPrev}
                showAvatar={!sameSenderAsNext}
                canModerate={current.can_manage}
                onReply={setReplyTo}
                onReact={(m, emoji) => void handleReact(m, emoji)}
                onDelete={setToDelete}
                onOpenImage={setLightbox}
                onJumpTo={jumpTo}
              />
              {lastMine?.id === message.id && seenBy.length > 0 && (
                <div className="mt-1 flex justify-end gap-1 pr-1" aria-label={`Seen by ${seenBy.map((m) => m.user.name).join(", ")}`}>
                  {current.kind === "direct" ? (
                    <span className="text-xs text-slate-400">Seen</span>
                  ) : (
                    seenBy.slice(0, 6).map((m) => (
                      <span key={m.user.id} title={`Seen by ${m.user.name}`} className="[&>*]:h-4 [&>*]:w-4 [&>*]:text-[8px]">
                        <Avatar name={m.user.name} avatarUrl={m.user.avatar_url} size="sm" />
                      </span>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
        {uploads.map((upload) => (
          <div key={upload.key} className="mt-2 flex justify-end">
            <div className="w-56 rounded-2xl bg-white px-3.5 py-2.5 text-sm shadow-sm ring-1 ring-slate-200">
              <p className="flex items-center gap-2 truncate font-medium text-slate-700">
                <UploadCloud className="h-4 w-4 flex-shrink-0 text-brand-600" /> {upload.name}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${Math.round(upload.progress * 100)}%` }} />
              </div>
            </div>
          </div>
        ))}
        {typing.length > 0 && (
          <div className="mt-3 flex items-center gap-2 pl-10">
            <span className="flex gap-1 rounded-2xl bg-white px-3 py-2.5 ring-1 ring-slate-200">
              <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
              <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
              <span className="typing-dot h-2 w-2 rounded-full bg-slate-400" />
            </span>
          </div>
        )}
      </div>

      {sendError && (
        <div className="flex items-center justify-between gap-3 border-t border-rose-100 bg-rose-50 px-4 py-2 text-sm text-rose-700" role="alert">
          {sendError}
          <button type="button" onClick={() => setSendError(null)} className="font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      <Composer
        disabledReason={disabledReason}
        allowVideo={bootstrap?.permissions.allow_video_uploads ?? true}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        onSendText={(text) => void handleSendText(text)}
        onSendFiles={(files) => void handleFiles(files)}
        onSendVoice={(blob, filename) => void uploadOne(blob, filename)}
        onTyping={handleTyping}
        autoFocusKey={current.id}
      />

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-brand-600/10 backdrop-blur-[1px]">
          <div className="rounded-3xl border-2 border-dashed border-brand-500 bg-white/90 px-8 py-6 text-center shadow-xl">
            <UploadCloud className="mx-auto h-10 w-10 text-brand-600" />
            <p className="mt-2 font-semibold text-ink">Drop to send</p>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {listPane}
      {selectedId ? chatPane ?? <section className="flex flex-1 items-center justify-center bg-sand text-sm text-slate-400">Loading…</section> : emptyPane}

      {infoOpen && detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/30 2xl:static 2xl:z-auto 2xl:w-[22rem] 2xl:flex-shrink-0 2xl:border-l 2xl:border-slate-200 2xl:bg-transparent" onClick={(e) => e.target === e.currentTarget && setInfoOpen(false)}>
          <div className="h-full w-[min(24rem,100vw)] shadow-2xl 2xl:w-full 2xl:shadow-none">
            <ConversationInfo
              detail={detail}
              meId={meId}
              isSystemAdmin={user?.role === "admin"}
              onlineUserIds={onlineUserIds}
              onClose={() => setInfoOpen(false)}
              onRename={async (name, description) => {
                try {
                  setDetail(await updateGroup(detail.id, { name: detail.is_default ? undefined : name, description }));
                  void loadConversations();
                } catch (error) {
                  setSendError(getApiErrorMessage(error, "Couldn't save the group details."));
                }
              }}
              onAddPeople={() => setModal("add")}
              onToggleMute={async (member: ChatMember) => {
                try {
                  setDetail(await updateMember(detail.id, member.user.id, { is_muted: !member.is_muted }));
                } catch (error) {
                  setSendError(getApiErrorMessage(error, "Couldn't update that member."));
                }
              }}
              onRemove={(member) =>
                setConfirmAction({
                  title: "Remove from group",
                  message: `Remove ${member.user.name} from “${detail.name}”? They won't see new messages.`,
                  label: "Remove",
                  run: async () => {
                    await removeMember(detail.id, member.user.id);
                    await loadDetail(detail.id);
                  },
                })
              }
              onMessage={(member) => {
                setInfoOpen(false);
                void openDirectWith(member.user.id).catch((error) =>
                  setSendError(getApiErrorMessage(error, "You can't message this person directly.")),
                );
              }}
              onLeave={() =>
                setConfirmAction({
                  title: "Leave group",
                  message: `Leave “${detail.name}”? You can be added back by an admin.`,
                  label: "Leave",
                  run: async () => {
                    await removeMember(detail.id, meId);
                    await loadConversations();
                    navigate(basePath, { replace: true });
                  },
                })
              }
              onDelete={() =>
                setConfirmAction({
                  title: "Delete group",
                  message: `Delete “${detail.name}” and all of its messages for everyone? This can't be undone.`,
                  label: "Delete group",
                  run: async () => {
                    await deleteGroup(detail.id);
                    await loadConversations();
                    navigate(basePath, { replace: true });
                  },
                })
              }
            />
          </div>
        </div>
      )}

      <NewConversationModal
        open={modal !== null}
        mode={modal ?? "direct"}
        excludeIds={modal === "add" ? detail?.members.map((m) => m.user.id) ?? [] : []}
        onClose={() => setModal(null)}
        onOpenDirect={async (person) => openDirectWith(person.id)}
        onCreateGroup={async (name, description, memberIds) => {
          const created = await createGroup({ name, description, member_ids: memberIds });
          await loadConversations();
          navigate(`${basePath}/${created.id}`);
        }}
        onAddMembers={async (memberIds) => {
          if (!detail) return;
          setDetail(await addMembers(detail.id, memberIds));
          void loadConversations();
        }}
      />

      <ImagePreviewModal
        open={lightbox !== null}
        onClose={() => setLightbox(null)}
        imagePath={lightbox?.attachment?.url ?? null}
        title={lightbox?.sender ? `Photo from ${lightbox.sender.name}` : "Photo"}
      />

      <ConfirmDialog
        open={toDelete !== null}
        title={toDelete?.sender?.id === meId ? "Unsend message" : "Remove message"}
        message={
          toDelete?.sender?.id === meId
            ? "This removes the message for everyone in the conversation."
            : "Remove this message for everyone? Use this for messages that break the house rules."
        }
        confirmLabel={toDelete?.sender?.id === meId ? "Unsend" : "Remove"}
        isConfirming={confirmBusy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setToDelete(null)}
      />

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction?.title ?? ""}
        message={confirmAction?.message ?? ""}
        confirmLabel={confirmAction?.label}
        isConfirming={confirmBusy}
        onConfirm={() => void runConfirm()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
