import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getAccessToken, getFreshAccessToken } from "../services/apiClient";
import {
  chatSocketUrl,
  getChatBootstrap,
  getUnreadTotal,
  type CallSummary,
  type ChatBootstrap,
} from "../services/chatService";

export type ChatEvent = { type: string; [key: string]: unknown };
type Listener = (event: ChatEvent) => void;

interface TypingEntry {
  userId: number;
  name: string;
  until: number;
}

interface ChatContextValue {
  status: "connecting" | "online" | "offline";
  bootstrap: ChatBootstrap | null;
  unreadTotal: number;
  setUnreadTotal: (total: number) => void;
  refreshUnread: () => void;
  onlineUserIds: Set<number>;
  typingByConversation: Record<number, TypingEntry[]>;
  activeCalls: Record<number, CallSummary>;
  /** The conversation currently open on screen (so it doesn't count as unread). */
  setViewingConversation: (id: number | null) => void;
  subscribe: (listener: Listener) => () => void;
  send: (event: ChatEvent) => boolean;
}

const ChatContext = createContext<ChatContextValue | undefined>(undefined);

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000];

/**
 * One realtime connection per signed-in Client/Admin, shared by the whole
 * portal: the Messages page, the sidebar unread badge and incoming calls
 * (which can ring on any page).
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ChatContextValue["status"]>("connecting");
  const [bootstrap, setBootstrap] = useState<ChatBootstrap | null>(null);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<number>>(new Set());
  const [typingByConversation, setTyping] = useState<Record<number, TypingEntry[]>>({});
  const [activeCalls, setActiveCalls] = useState<Record<number, CallSummary>>({});

  const listeners = useRef(new Set<Listener>());
  const socketRef = useRef<WebSocket | null>(null);
  const viewingRef = useRef<number | null>(null);
  const meRef = useRef<number | null>(null);

  const emit = useCallback((event: ChatEvent) => {
    listeners.current.forEach((listener) => {
      try {
        listener(event);
      } catch (error) {
        console.error("Chat listener failed", error);
      }
    });
  }, []);

  const refreshUnread = useCallback(() => {
    getUnreadTotal()
      .then(setUnreadTotal)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    getChatBootstrap()
      .then((data) => {
        setBootstrap(data);
        setUnreadTotal(data.unread_total);
        meRef.current = data.me.id;
      })
      .catch(() => undefined);
  }, []);

  // Expire typing indicators.
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setTyping((current) => {
        let changed = false;
        const next: Record<number, TypingEntry[]> = {};
        for (const [key, entries] of Object.entries(current)) {
          const alive = entries.filter((e) => e.until > now);
          if (alive.length !== entries.length) changed = true;
          if (alive.length) next[Number(key)] = alive;
        }
        return changed ? next : current;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let disposed = false;
    let attempt = 0;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;
    let forceRefresh = false;

    const handle = (event: ChatEvent) => {
      switch (event.type) {
        case "ready": {
          setOnlineUserIds(new Set((event.online_user_ids as number[]) ?? []));
          const calls: Record<number, CallSummary> = {};
          for (const call of (event.active_calls as CallSummary[]) ?? []) {
            calls[call.conversation_id] = call;
          }
          setActiveCalls(calls);
          break;
        }
        case "presence": {
          const userId = event.user_id as number;
          setOnlineUserIds((current) => {
            const next = new Set(current);
            if (event.online) next.add(userId);
            else next.delete(userId);
            return next;
          });
          break;
        }
        case "typing": {
          const conversationId = event.conversation_id as number;
          const entry = {
            userId: event.user_id as number,
            name: String(event.name ?? ""),
            until: Date.now() + 4000,
          };
          setTyping((current) => ({
            ...current,
            [conversationId]: [
              ...(current[conversationId] ?? []).filter((e) => e.userId !== entry.userId),
              entry,
            ],
          }));
          break;
        }
        case "message.new": {
          const message = event.message as { sender: { id: number } | null; conversation_id: number };
          const fromMe = message.sender?.id === meRef.current;
          const viewing =
            viewingRef.current === message.conversation_id && document.visibilityState === "visible";
          if (!fromMe && !viewing) setUnreadTotal((n) => n + 1);
          // A new message ends that person's typing indicator.
          if (message.sender) {
            setTyping((current) => {
              const list = current[message.conversation_id];
              if (!list) return current;
              return {
                ...current,
                [message.conversation_id]: list.filter((e) => e.userId !== message.sender!.id),
              };
            });
          }
          break;
        }
        case "call.state": {
          const conversationId = event.conversation_id as number;
          setActiveCalls((current) => {
            const next = { ...current };
            if (event.active && event.call) next[conversationId] = event.call as CallSummary;
            else delete next[conversationId];
            return next;
          });
          break;
        }
        case "conversation.removed":
          refreshUnread();
          break;
      }
      emit(event);
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      const delay = RECONNECT_DELAYS[Math.min(attempt, RECONNECT_DELAYS.length - 1)];
      attempt += 1;
      reconnectTimer = window.setTimeout(connect, delay);
    };

    async function connect() {
      if (disposed) return;
      setStatus("connecting");
      let token = forceRefresh ? null : getAccessToken();
      if (!token) token = await getFreshAccessToken();
      forceRefresh = false;
      if (disposed) return;
      if (!token) {
        setStatus("offline");
        scheduleReconnect();
        return;
      }

      const socket = new WebSocket(chatSocketUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        socket.send(JSON.stringify({ type: "auth", token }));
      };
      socket.onmessage = (message) => {
        let event: ChatEvent;
        try {
          event = JSON.parse(message.data);
        } catch {
          return;
        }
        if (event.type === "ready") {
          const wasReconnect = attempt > 0;
          attempt = 0;
          setStatus("online");
          window.clearInterval(pingTimer);
          pingTimer = window.setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping" }));
          }, 25_000);
          if (wasReconnect) {
            // Anything that happened while we were offline: refetch.
            refreshUnread();
            emit({ type: "reconnected" });
          }
        }
        handle(event);
      };
      socket.onclose = (close) => {
        window.clearInterval(pingTimer);
        if (socketRef.current === socket) socketRef.current = null;
        if (disposed) return;
        setStatus("offline");
        emit({ type: "disconnected" });
        // 4401 = token expired/invalid: get a fresh one before retrying.
        if (close.code === 4401) forceRefresh = true;
        scheduleReconnect();
      };
      socket.onerror = () => {
        socket.close();
      };
    }

    void connect();

    const onVisible = () => {
      if (document.visibilityState === "visible" && !socketRef.current && !disposed) {
        window.clearTimeout(reconnectTimer);
        attempt = 0;
        void connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      window.clearInterval(pingTimer);
      document.removeEventListener("visibilitychange", onVisible);
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket?.readyState === WebSocket.CONNECTING) {
        // Closing a socket that's still connecting logs a browser warning
        // (it happens on every dev re-mount); close it as soon as it opens.
        socket.onmessage = null;
        socket.onerror = null;
        socket.onopen = () => socket.close();
      } else {
        socket?.close();
      }
    };
  }, [emit, refreshUnread]);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const send = useCallback((event: ChatEvent) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(event));
    return true;
  }, []);

  const setViewingConversation = useCallback((id: number | null) => {
    viewingRef.current = id;
  }, []);

  const value = useMemo<ChatContextValue>(
    () => ({
      status,
      bootstrap,
      unreadTotal,
      setUnreadTotal,
      refreshUnread,
      onlineUserIds,
      typingByConversation,
      activeCalls,
      setViewingConversation,
      subscribe,
      send,
    }),
    [
      status,
      bootstrap,
      unreadTotal,
      refreshUnread,
      onlineUserIds,
      typingByConversation,
      activeCalls,
      setViewingConversation,
      subscribe,
      send,
    ],
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used within ChatProvider");
  return ctx;
}

/** The realtime connection if this page has one (portal pages), else null
 * (public pages) - for components used in both places. */
export function useChatOptional(): ChatContextValue | null {
  return useContext(ChatContext) ?? null;
}

/** Like useChatEvents, but a no-op where there is no realtime connection. */
export function useOptionalChatEvents(listener: Listener) {
  const ctx = useChatOptional();
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    if (!ctx) return;
    return ctx.subscribe((event) => ref.current(event));
  }, [ctx]);
}

/** Subscribe to realtime chat events for the lifetime of a component. */
export function useChatEvents(listener: Listener) {
  const { subscribe } = useChat();
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => subscribe((event) => ref.current(event)), [subscribe]);
}
