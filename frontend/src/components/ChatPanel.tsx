import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bot, Loader2, Lock, Send, Sparkles } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  answerBoardingQuestion,
  CHAT_STARTER_SUGGESTIONS,
} from "../utils/boardingChatbot";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const GUEST_WELCOME: ChatMessage = {
  role: "assistant",
  content:
    "Hi! I'm the E-Bayad Assistant. Please sign in with your Google account first so you can ask about rooms, rent, reservations, and more.",
};

const AUTH_WELCOME: ChatMessage = {
  role: "assistant",
  content:
    "Hi! I'm the E-Bayad Assistant. Ask me about available rooms, rent, how to reserve, down payment, location, or how to contact us.",
};

interface ChatPanelProps {
  /** Compact height for the floating widget */
  compact?: boolean;
  className?: string;
}

export function ChatPanel({ compact = false, className = "" }: ChatPanelProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  const canAsk = Boolean(user);
  const [messages, setMessages] = useState<ChatMessage[]>([GUEST_WELCOME]);
  const [suggestions, setSuggestions] = useState<string[]>(CHAT_STARTER_SUGGESTIONS);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loginTo = "/login";
  const loginState = { from: location.pathname + location.search || "/" };

  useEffect(() => {
    setMessages([canAsk ? AUTH_WELCOME : GUEST_WELCOME]);
    setSuggestions(CHAT_STARTER_SUGGESTIONS);
    setInput("");
  }, [canAsk]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    if (!canAsk) {
      setMessages((prev) => [
        ...prev,
        { role: "user", content: trimmed },
        {
          role: "assistant",
          content:
            "Please sign in with your Google (Gmail) account first. After you log in, you can ask me anything about the boarding house.",
        },
      ]);
      setInput("");
      return;
    }

    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    setBusy(true);

    try {
      const data = await answerBoardingQuestion(trimmed);
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      if (data.suggestions.length) setSuggestions(data.suggestions);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "Sorry — something went wrong. You can still browse Available Rooms or use the Contact page.",
        },
      ]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(input);
  }

  const listHeight = compact ? "min-h-[220px] max-h-[280px]" : "min-h-[320px] max-h-[420px]";

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-lg ${className}`}
    >
      <div className="flex items-center gap-3 border-b border-brand-100 bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-3 text-white">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
          <Bot size={20} strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-semibold">E-Bayad Assistant</p>
          <p className="text-xs text-brand-100">
            {canAsk ? "Ask about rooms, rent & reservations" : "Sign in with Google to chat"}
          </p>
        </div>
        {canAsk ? (
          <Sparkles size={16} className="opacity-80" aria-hidden />
        ) : (
          <Lock size={16} className="opacity-90" aria-hidden />
        )}
      </div>

      <div
        className={`space-y-3 overflow-y-auto overscroll-contain bg-sand/40 px-3 py-3 sm:px-4 ${listHeight}`}
      >
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                message.role === "user"
                  ? "rounded-br-md bg-brand-600 text-white"
                  : "rounded-bl-md border border-brand-100 bg-white text-slate-700"
              }`}
            >
              {message.content}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-brand-100 bg-white px-3.5 py-2.5 text-sm text-slate-500 shadow-sm">
              <Loader2 size={14} className="animate-spin text-brand-600" />
              Typing…
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {!isLoading && !canAsk && (
        <div className="border-t border-amber-100 bg-amber-50 px-3 py-3">
          <p className="text-xs leading-relaxed text-amber-900">
            Chat is available after you sign in with Google. This helps us keep conversations tied
            to real visitors.
          </p>
          <Link
            to={loginTo}
            state={loginState}
            className="mt-2 inline-flex items-center justify-center rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
          >
            Sign in with Google
          </Link>
        </div>
      )}

      {canAsk && suggestions.length > 0 && !busy && (
        <div className="flex flex-wrap gap-1.5 border-t border-brand-50 bg-white px-3 py-2.5">
          {suggestions.slice(0, 4).map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => void ask(chip)}
              className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 transition-colors hover:bg-brand-100"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-brand-100 bg-white px-3 py-3"
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            canAsk
              ? "Ask about rooms, prices, reservations…"
              : "Sign in with Google to ask a question…"
          }
          disabled={busy || !canAsk || isLoading}
          maxLength={1000}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-sand/50 px-3 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200 disabled:cursor-not-allowed disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={busy || !canAsk || !input.trim() || isLoading}
          aria-label="Send message"
          className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send size={16} strokeWidth={2.25} />
        </button>
      </form>
    </div>
  );
}
