import {
  BedDouble,
  Bot,
  CalendarCheck,
  ClipboardList,
  CreditCard,
  Lock,
  Maximize2,
  Navigation,
  Phone,
  RotateCcw,
  Send,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useSiteSettings } from "../../context/SiteSettingsContext";
import { getCurrentPosition, type TravelMode } from "../../services/geoService";
import { answer, directionsReply, welcome } from "../../utils/assistant/engine";
import {
  EMPTY_MEMORY,
  type AssistantAction,
  type AssistantBlock,
  type AssistantContext,
  type AssistantMemory,
  type AssistantRole,
} from "../../utils/assistant/types";
import { AssistantBlockView } from "./AssistantBlocks";

interface ChatItem {
  id: string;
  role: "user" | "assistant";
  text?: string;
  blocks?: AssistantBlock[];
}

interface Saved {
  items: ChatItem[];
  memory: AssistantMemory;
  suggestions: string[];
}

const MODE_LABEL: Record<TravelMode, string> = { car: "driving", bike: "by bike", foot: "walking" };

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function useAssistantContext(): AssistantContext {
  const { user } = useAuth();
  const { settings } = useSiteSettings();
  return useMemo(() => {
    const role: AssistantRole = !user ? "guest" : user.role === "admin" ? "admin" : user.role === "client" ? "client" : "visitor";
    const c = settings?.contact;
    const l = settings?.location;
    const p = settings?.payment;
    const fee = p?.reservation_fee ? Number(p.reservation_fee) : 0;
    return {
      role,
      firstName: user?.name.split(" ")[0] ?? "",
      knowledge: {
        businessName: c?.business_name || "the boarding house",
        owner: c?.owner_name ?? "",
        email: c?.email ?? "",
        phone: c?.phone ?? "",
        address: c?.address ?? "",
        officeHours: c?.office_hours ?? "",
        facebookLabel: c?.facebook_label ?? "",
        facebookUrl: c?.facebook_url ?? "",
        mapsUrl: c?.maps_url ?? "",
        pinned: Boolean(l?.is_pinned),
        lat: l?.latitude ?? 0,
        lng: l?.longitude ?? 0,
        zoom: l?.zoom ?? 17,
        landmarks: l?.landmarks ?? "",
        reservationFee: fee > 0 ? fee : null,
        payment: {
          gcashName: p?.gcash_name ?? "",
          gcashNumber: p?.gcash_number ?? "",
          gcashQrUrl: p?.gcash_qr_url ?? null,
          mayaName: p?.maya_name ?? "",
          mayaNumber: p?.maya_number ?? "",
          bankName: p?.bank_name ?? "",
          bankAccountName: p?.bank_account_name ?? "",
          bankAccountNumber: p?.bank_account_number ?? "",
          acceptCash: Boolean(p?.accept_cash),
          instructions: p?.instructions ?? "",
        },
      },
    };
  }, [user, settings]);
}

const QUICK: Record<AssistantRole, { icon: LucideIcon; label: string; question: string }[]> = {
  guest: [
    { icon: BedDouble, label: "Available rooms", question: "Show available rooms" },
    { icon: CalendarCheck, label: "How to reserve", question: "How do I reserve a room?" },
    { icon: Navigation, label: "Directions", question: "How do I get to the boarding house?" },
    { icon: Phone, label: "Contact owner", question: "How do I contact the owner?" },
  ],
  visitor: [
    { icon: CalendarCheck, label: "My reservation", question: "What's my reservation status?" },
    { icon: BedDouble, label: "Available rooms", question: "Show available rooms" },
    { icon: Wallet, label: "Down payment", question: "How much is the down payment?" },
    { icon: Navigation, label: "Directions", question: "How do I get to the boarding house?" },
  ],
  client: [
    { icon: Wallet, label: "My balance", question: "What's my balance?" },
    { icon: CalendarCheck, label: "Next payment", question: "When is my next payment?" },
    { icon: CreditCard, label: "Pay online", question: "How do I pay online?" },
    { icon: Navigation, label: "Directions", question: "How do I get to the boarding house?" },
  ],
  admin: [
    { icon: ClipboardList, label: "What needs me", question: "What needs my attention?" },
    { icon: CalendarCheck, label: "Approve a reservation", question: "How do I approve a reservation?" },
    { icon: Wallet, label: "Edit a payment", question: "How do I edit a payment?" },
    { icon: BedDouble, label: "Rooms", question: "Show available rooms" },
  ],
};

interface AssistantChatProps {
  variant?: "floating" | "page";
  onClose?: () => void;
  /** Called after a button opens another page (the floating panel closes on phones). */
  onNavigate?: () => void;
  className?: string;
}

export function AssistantChat({ variant = "floating", onClose, onNavigate, className = "" }: AssistantChatProps) {
  const { user, isLoading } = useAuth();
  const ctx = useAssistantContext();
  const location = useLocation();
  const canAsk = Boolean(user);
  const storageKey = `ebayad:assistant:v2:${user?.id ?? "guest"}`;

  const fresh = useCallback((): Saved => {
    const hello = welcome(ctx);
    return { items: [{ id: newId(), role: "assistant", blocks: hello.blocks }], memory: EMPTY_MEMORY, suggestions: hello.suggestions };
  }, [ctx]);

  const [state, setState] = useState<Saved>(() => {
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw) as Saved;
    } catch {
      /* start fresh */
    }
    return fresh();
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastAssistantRef = useRef<HTMLDivElement>(null);
  const memoryRef = useRef(state.memory);
  memoryRef.current = state.memory;

  // A different person signed in (or out): their own conversation.
  const keyRef = useRef(storageKey);
  useEffect(() => {
    if (keyRef.current === storageKey) return;
    keyRef.current = storageKey;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      setState(raw ? (JSON.parse(raw) as Saved) : fresh());
    } catch {
      setState(fresh());
    }
  }, [storageKey, fresh]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify({ ...state, items: state.items.slice(-40) }));
    } catch {
      /* storage full or blocked - the chat still works */
    }
  }, [state, storageKey]);

  // New assistant answer: show its beginning (long answers stay readable).
  const lastItem = state.items[state.items.length - 1];
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    if (lastItem?.role === "assistant" && lastAssistantRef.current && state.items.length > 1) {
      box.scrollTo({ top: Math.max(0, lastAssistantRef.current.offsetTop - 12), behavior: "smooth" });
    } else {
      box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
    }
  }, [lastItem?.id, lastItem?.role, state.items.length]);

  useEffect(() => {
    if (busy) {
      const box = scrollRef.current;
      box?.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
    }
  }, [busy]);

  const push = (item: Omit<ChatItem, "id">) =>
    setState((s) => ({ ...s, items: [...s.items, { ...item, id: newId() }] }));

  async function send(raw: string, shown?: string) {
    const message = raw.trim();
    if (!message || busy) return;
    // "Directions from my location" / "from here": use the device's location.
    if (
      canAsk &&
      ctx.knowledge.pinned &&
      /(from|galing|gikan)\s+(my (current )?location|here|where i am|dito|diri)|^directions from my location$/i.test(message)
    ) {
      setInput("");
      const mode: TravelMode = /\b(walk|walking|foot|lakad)\b/i.test(message)
        ? "foot"
        : /\b(bike|bicycle)\b/i.test(message)
          ? "bike"
          : memoryRef.current.travelMode;
      void directionsFromHere(mode);
      return;
    }
    setInput("");
    push({ role: "user", text: shown ?? message });
    if (!canAsk) {
      push({ role: "assistant", blocks: [{ kind: "text", text: "Please **sign in** first - it only takes a moment with your Google account. Then ask me anything about the boarding house." }] });
      return;
    }
    setBusy("Thinking");
    const started = Date.now();
    try {
      const result = await answer(message, ctx, memoryRef.current);
      await wait(Math.max(0, 450 - (Date.now() - started)));
      setState((s) => ({
        items: [...s.items, { id: newId(), role: "assistant", blocks: result.blocks }],
        memory: { ...s.memory, ...result.memory },
        suggestions: result.suggestions.length ? result.suggestions : s.suggestions,
      }));
    } catch {
      push({ role: "assistant", blocks: [{ kind: "text", text: "Sorry - something went wrong on my side. Please try again." }] });
    } finally {
      setBusy(null);
      if (window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus();
    }
  }

  async function directionsFromHere(mode: TravelMode) {
    if (busy) return;
    push({ role: "user", text: `Directions from my location (${MODE_LABEL[mode]})` });
    setBusy("Finding your location");
    try {
      const here = await getCurrentPosition();
      setBusy("Planning the route");
      const result = await directionsReply(here, "your location", mode, ctx);
      setState((s) => ({
        items: [...s.items, { id: newId(), role: "assistant", blocks: result.blocks }],
        memory: { ...s.memory, ...result.memory },
        suggestions: result.suggestions,
      }));
    } catch (error) {
      setState((s) => ({
        ...s,
        items: [
          ...s.items,
          {
            id: newId(),
            role: "assistant",
            blocks: [
              { kind: "text", text: `${(error as Error).message} You can also **type where you're coming from**, for example "from Cantilan town hall".` },
            ],
          },
        ],
        memory: { ...s.memory, awaitingOrigin: true, travelMode: mode },
      }));
    } finally {
      setBusy(null);
    }
  }

  function onAction(action: AssistantAction) {
    if (action.type === "ask") void send(action.text);
    else if (action.type === "directions") void directionsFromHere(action.mode);
  }

  function reset() {
    setState(fresh());
    setInput("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  }

  // Grow the box with the text (up to 4 lines).
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [input]);

  const onlyWelcome = state.items.length === 1;
  const lastAssistantId = [...state.items].reverse().find((i) => i.role === "assistant")?.id;
  const height = variant === "page" ? "h-[min(46rem,calc(100dvh-11rem))] min-h-[30rem]" : "h-[min(40rem,calc(100dvh-7rem))]";

  return (
    <section
      className={`flex ${height} flex-col overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-2xl shadow-brand-900/10 ${className}`}
      aria-label="E-Bayad Assistant"
    >
      {/* Header */}
      <header className="relative flex items-center gap-3 overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-4 py-3.5 text-white">
        {/* Decorative glow, clipped so it can't make the header scrollable. */}
        <span className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          <span className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
        </span>
        <span className="relative inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
          <Bot className="h-6 w-6" strokeWidth={1.75} aria-hidden />
          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-brand-700" aria-hidden />
        </span>
        <div className="relative min-w-0 flex-1">
          <p className="font-display text-[1.02rem] font-bold leading-tight">E-Bayad Assistant</p>
          <p className="truncate text-xs text-brand-100">{canAsk ? "Online · rooms, payments, directions & more" : "Sign in to chat"}</p>
        </div>
        <div className="relative flex items-center gap-1">
          <button type="button" onClick={reset} title="New conversation" aria-label="Start a new conversation" className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-white/85 transition hover:bg-white/15 hover:text-white">
            <RotateCcw className="h-4 w-4" />
          </button>
          {variant === "floating" && (
            <Link to="/ai-assistant" onClick={onNavigate} title="Open full screen" aria-label="Open the assistant full screen" className="hidden h-9 w-9 items-center justify-center rounded-xl text-white/85 transition hover:bg-white/15 hover:text-white sm:inline-flex">
              <Maximize2 className="h-4 w-4" />
            </Link>
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Close the assistant" className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-white/85 transition hover:bg-white/15 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      {/* Conversation */}
      <div ref={scrollRef} className="relative min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-gradient-to-b from-sand/60 to-white px-3 py-4 scroll-thin sm:px-4" role="log" aria-live="polite">
        {state.items.map((item) =>
          item.role === "user" ? (
            <div key={item.id} className="flex justify-end chat-in">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2.5 text-[0.92rem] leading-relaxed text-white shadow-sm">
                {item.text}
              </p>
            </div>
          ) : (
            <div key={item.id} ref={item.id === lastAssistantId ? lastAssistantRef : undefined} className="flex items-start gap-2 chat-in">
              <span className="mt-1 inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm">
                <Bot className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 max-w-[calc(100%-2.25rem)] flex-1 space-y-2.5 rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-3.5 py-3 text-[0.92rem] leading-relaxed text-slate-700 shadow-sm">
                {(item.blocks ?? []).map((block, i) => (
                  <AssistantBlockView key={i} block={block} onAction={onAction} onNavigate={onNavigate} />
                ))}
              </div>
            </div>
          ),
        )}

        {onlyWelcome && canAsk && (
          <div className="grid grid-cols-2 gap-2 pl-9 chat-in">
            {QUICK[ctx.role].map(({ icon: Icon, label, question }) => (
              <button
                key={label}
                type="button"
                onClick={() => void send(question)}
                className="group flex items-center gap-2 rounded-2xl border border-brand-100 bg-white px-3 py-2.5 text-left text-[0.85rem] font-semibold text-ink shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md active:scale-[0.98]"
              >
                <span className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-600 group-hover:text-white">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="leading-tight">{label}</span>
              </button>
            ))}
          </div>
        )}

        {busy && (
          <div className="flex items-center gap-2 chat-in" aria-label={busy}>
            <span className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
              <Bot className="h-4 w-4" aria-hidden />
            </span>
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-500 shadow-sm">
              <span className="inline-flex gap-1" aria-hidden>
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-500" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-500" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-500" />
              </span>
              {busy}…
            </div>
          </div>
        )}
      </div>

      {/* Suggestions */}
      {canAsk && !busy && state.suggestions.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3 py-2 scroll-thin">
          {state.suggestions.slice(0, 4).map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => void send(chip)}
              className="flex-shrink-0 whitespace-nowrap rounded-full border border-brand-200 bg-brand-50/70 px-3 py-1.5 text-xs font-semibold text-brand-800 transition-all duration-150 hover:bg-brand-100 active:scale-[0.97]"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      {!isLoading && !canAsk ? (
        <div className="flex items-center gap-3 border-t border-amber-100 bg-amber-50/80 px-4 py-3">
          <Lock className="h-4 w-4 flex-shrink-0 text-amber-700" aria-hidden />
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-amber-900">Sign in to chat. Visitors use Google; tenants use their username and password.</p>
          <Link
            to="/login"
            state={{ from: location.pathname + location.search }}
            onClick={onNavigate}
            className="inline-flex flex-shrink-0 items-center rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-700"
          >
            Sign in
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send(input);
          }}
          className="flex items-end gap-2 border-t border-slate-100 bg-white px-3 py-3"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask anything - rooms, payments, directions…"
            maxLength={500}
            disabled={isLoading}
            aria-label="Message the assistant"
            className="max-h-28 min-h-[2.75rem] min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-[0.92rem] text-ink placeholder:text-slate-400 transition focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-100"
          />
          <button
            type="submit"
            disabled={Boolean(busy) || !input.trim()}
            aria-label="Send"
            className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm transition-all duration-150 hover:bg-brand-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" strokeWidth={2.25} />
          </button>
        </form>
      )}
    </section>
  );
}
